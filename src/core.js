// The rules of Good Terms: whose turn it is, when it is due, and what goes on each person's record.
import { DEFAULT, daysAhead, isOpenProvince, rulesFor, visitProblem } from './rules.js';
import { randomBytes } from 'node:crypto';
import { addDays, daysBetween, fmtDay, fmtMonth, fmtSlot, isDay, isTime, localDay, localStamp, rentDue } from './dates.js';

/** A problem the person can fix. Its message is shown to them. */
export class UserError extends Error {}
const fail = (m) => { throw new UserError(m); };

export const REPLY_DAYS = { urgent: 1, normal: 3 };
const CHOOSE_DAYS = 2, CONFIRM_DAYS = 3, AUTO_CLOSE_DAYS = 7;
export const ROOMS = ['Kitchen', 'Bathroom', 'Bedroom', 'Living room', 'Whole home', 'Building or outside'];
export const PRAISE = ['Quick', 'Clear', 'Respectful'];
export const CATEGORIES = {
  landlord: { reply: 'Replied by the agreed date', repair: 'Finished repairs on the agreed day', visit: 'Agreed a time before visiting' },
  renter: { rent: 'Paid rent by the due date', reply: 'Replied by the agreed date', access: 'Gave access as agreed' },
};
export const LEASE_ANSWERS = {
  renter: { year: 'Stay for another year', month: 'Stay month to month', change: 'I may move out' },
  landlord: { year: 'Offer another year', month: 'Continue month to month', change: 'I need to discuss a change' },
};
/** Who acts at each stage, and which commitment its deadline belongs to. */
const STAGES = {
  reply: { role: 'landlord', category: 'reply' },
  choose: { role: 'renter', category: 'reply' },
  booked: { role: 'landlord', category: 'repair' },
  confirm: { role: 'renter', category: 'reply' },
};
export const turnRole = (item) => STAGES[item.stage]?.role ?? null;
export const isOpen = (item) => item.stage in STAGES;

export const text = (v, max, what, min = 1) => {
  const s = String(v ?? '').replace(/\r\n/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').trim();
  if (s.length < min) fail(`Please fill in ${what}.`);
  if (s.length > max) fail(`Please keep ${what} under ${max} characters.`);
  return s;
};
const token = () => randomBytes(24).toString('base64url');

export function createCore(db, now = Date.now) {
  const today = () => localDay(now());
  /** Dates and times follow the clock where the home is. */
  const provinceOf = (homeId) => db.get('SELECT province FROM home_places WHERE home_id=?', homeId)?.province ?? null;
  const zoneAt = (homeId) => rulesFor(provinceOf(homeId)).zone;
  const dayAt = (homeId) => localDay(now(), zoneAt(homeId));
  const checkProvince = (p) => (isOpenProvince(p) ? p : fail(p === 'QC' ? 'Good Terms is not open in Quebec yet. It needs a French version first.' : 'Please choose the province.'));
  function setProvince(homeId, province) {
    checkProvince(province);
    db.run('INSERT INTO home_places VALUES(?,?) ON CONFLICT(home_id) DO UPDATE SET province=excluded.province', homeId, province); touch(homeId);
  }
  /** For homes made before provinces were added. Later changes go through propose, so both people agree. */
  const choosePlace = (homeId, userId, province) => db.tx(() => { const { home } = member(homeId, userId); if (home.place) fail('The province is already set for this home.'); setProvince(homeId, province); });
  const touch = (homeId) => db.run('UPDATE homes SET rev=rev+1 WHERE id=?', homeId);

  // ---- Homes and people ----
  function homeFields(f) {
    const cents = Math.round(Number(String(f.rent ?? '').replace(/[$,\s]/g, '')) * 100);
    if (!(cents > 0 && cents < 1e8)) fail('Please enter the monthly rent as a number, such as 2350.');
    const day = Number(f.rent_day);
    if (!Number.isInteger(day) || day < 1 || day > 31) fail('Please choose the day rent is due, from 1 to 31.');
    const end = f.lease_end || null;
    if (end && !isDay(end)) fail('Please enter a valid lease end date, or leave it empty.');
    return { label: text(f.label, 60, 'a name for the home'), address: text(f.address, 160, 'the address', 0), rent_cents: cents, rent_day: day, lease_end: end };
  }
  const createHome = (userId, role, fields) => db.tx(() => {
    if (!CATEGORIES[role]) fail('Please choose whether you are the renter or the landlord.');
    const h = homeFields(fields);
    const id = Number(db.run('INSERT INTO homes(label,address,rent_cents,rent_day,lease_end,created) VALUES(?,?,?,?,?,?)', h.label, h.address, h.rent_cents, h.rent_day, h.lease_end, now()).lastInsertRowid);
    db.run('INSERT INTO members(home_id,user_id,role,joined,last_read) VALUES(?,?,?,?,?)', id, userId, role, now(), 0);
    if (fields.province) setProvince(id, fields.province);
    newInvite(id, userId);
    return id;
  });
  /** The home as one member sees it, or null when the person does not belong to it. */
  function view(homeId, userId) {
    const home = db.get('SELECT * FROM homes WHERE id=?', homeId);
    const people = db.all('SELECT m.*, u.name, u.email FROM members m JOIN users u ON u.id=m.user_id WHERE home_id=?', homeId);
    const me = people.find((p) => p.user_id === userId);
    if (!home || !me) return null;
    home.place = provinceOf(homeId); home.province = home.place ?? DEFAULT; home.zone = rulesFor(home.province).zone;
    return { home, me, other: people.find((p) => p.user_id !== userId) ?? null, people };
  }
  const member = (homeId, userId, { open = true, both = false } = {}) => {
    const v = view(homeId, userId) ?? fail('That home is not available.');
    if (open && v.home.closed) fail('This home is closed, so nothing new can be added.');
    if (both && !v.other) fail('This works once the other person has joined.');
    return v;
  };
  const homesOf = (userId) => db.all('SELECT h.*, m.role FROM homes h JOIN members m ON m.home_id=h.id WHERE m.user_id=? ORDER BY h.closed, h.id DESC', userId);

  function newInvite(homeId, userId) {
    const { me, other } = member(homeId, userId);
    if (other) fail('Both people have already joined this home.');
    const t = token();
    db.run('INSERT INTO invites(token,home_id,role,expires) VALUES(?,?,?,?) ON CONFLICT(home_id) DO UPDATE SET token=excluded.token, expires=excluded.expires',
      t, homeId, me.role === 'renter' ? 'landlord' : 'renter', now() + 14 * 864e5);
    touch(homeId);
    return t;
  }
  const inviteFor = (homeId) => db.get('SELECT * FROM invites WHERE home_id=? AND expires>?', homeId, now()) ?? null;
  const invite = (t) => db.get(`SELECT i.*, h.label, h.address, h.rent_cents, h.rent_day, h.lease_end, u.name AS inviter, m.user_id AS inviter_id FROM invites i
    JOIN homes h ON h.id=i.home_id JOIN members m ON m.home_id=h.id JOIN users u ON u.id=m.user_id WHERE i.token=? AND i.expires>? AND h.closed=0`, t, now()) ?? null;
  const acceptInvite = (t, userId) => db.tx(() => {
    const i = invite(t) ?? fail('This invitation has expired or was already used. Ask for a new link.');
    if (i.inviter_id === userId) fail('You made this invitation. Send the link to the other person.');
    db.run('INSERT INTO members(home_id,user_id,role,joined) VALUES(?,?,?,?)', i.home_id, userId, i.role, now());
    db.run('DELETE FROM invites WHERE home_id=?', i.home_id);
    // Deadlines only start once there are two people to keep them.
    for (const it of db.all("SELECT * FROM items WHERE home_id=? AND stage IN ('reply','choose')", i.home_id)) db.run('UPDATE items SET due=? WHERE id=?', firstDue(it), it.id);
    touch(i.home_id);
    return i.home_id;
  });

  // ---- The record ----
  function commit(home, user, category, ref, { kept, late = 0, label, status = 'counted' }) {
    db.run(`INSERT INTO commitments(home_id,user_id,category,ref,kept,days_late,label,status,at) VALUES(?,?,?,?,?,?,?,?,?)
      ON CONFLICT(ref) DO UPDATE SET days_late=excluded.days_late`, home, user, category, ref, kept ? 1 : 0, late, label, status, now());
  }
  const holder = (homeId, role) => db.get('SELECT user_id FROM members WHERE home_id=? AND role=?', homeId, role)?.user_id;
  const refOf = (it) => `item:${it.id}:${it.seq}`;
  const tracked = (it) => it.stage in STAGES && !(it.stage === 'booked' && it.kind === 'visit');
  const LABEL = { reply: 'Reply about', choose: 'Choosing a time for', booked: 'Repair:', confirm: 'Confirming' };

  /** Records the outcome of the current step. A repair only counts as kept once the renter confirms it. */
  function settle(it) {
    if (!tracked(it)) return;
    const late = Math.max(0, daysBetween(it.due, dayAt(it.home_id)));
    if (it.stage === 'booked' && !late) return;
    const s = STAGES[it.stage];
    commit(it.home_id, holder(it.home_id, s.role), s.category, refOf(it), { kept: !late, late, label: `${LABEL[it.stage]} ${it.title}` });
  }
  /** Marks passed deadlines as missed even when nobody acts, so silence is recorded too. Returns newly overdue items. */
  const sweep = (homeId) => db.tx(() => {
    if (db.get('SELECT closed FROM homes WHERE id=?', homeId)?.closed || db.all('SELECT 1 FROM members WHERE home_id=?', homeId).length < 2) return [];
    const fresh = [];
    for (const it of db.all("SELECT * FROM items WHERE home_id=? AND stage IN ('reply','choose','booked','confirm') AND due<?", homeId, dayAt(homeId))) {
      if (!db.get('SELECT 1 FROM commitments WHERE ref=?', refOf(it))) { fresh.push(it); touch(homeId); }
      settle(it);
      if (it.stage === 'confirm' && daysBetween(it.due, dayAt(homeId)) >= AUTO_CLOSE_DAYS) {
        finish(it); log(it, null, 'was closed because nobody said it still needs work');
        db.run("UPDATE items SET stage='closed', due=NULL, updated=? WHERE id=?", now(), it.id);
      }
    }
    return fresh;
  });
  function finish(it) {
    if (it.kind === 'repair' && it.booked_ref && !db.get('SELECT 1 FROM commitments WHERE ref=?', it.booked_ref))
      commit(it.home_id, holder(it.home_id, 'landlord'), 'repair', it.booked_ref, { kept: true, label: `Repair: ${it.title}` });
  }

  // ---- Repairs and visits ----
  const log = (it, userId, t, note = '') => db.run('INSERT INTO events(item_id,user_id,text,note,at) VALUES(?,?,?,?,?)', it.id, userId, t, note, now());
  const replyDue = (urgent, homeId) => addDays(dayAt(homeId), urgent ? REPLY_DAYS.urgent : REPLY_DAYS.normal);
  const firstDue = (it) => (it.stage === 'reply' ? replyDue(it.urgent, it.home_id) : addDays(dayAt(it.home_id), CHOOSE_DAYS));

  /** visit: a landlord coming to a renter's home, where the province's entry rules apply in full. */
  function readSlots(list, urgent, province = DEFAULT, visit = true) {
    const { zone } = rulesFor(province), earliest = localStamp(now() + (urgent ? 0 : 864e5), zone), out = [];
    for (const s of list) {
      if (!s.date) continue; // an unused row
      if (!isDay(s.date) || !isTime(s.start) || !isTime(s.end)) fail('Each time needs a date, a start and an end.');
      if (s.end <= s.start) fail('Each time must end after it starts.');
      const problem = visitProblem(province, s, { urgent, visit }); if (problem) fail(problem);
      if (`${s.date}T${s.start}` < earliest) fail(urgent ? 'Please offer times that are still ahead.' : 'Please offer times at least 24 hours from now.');
      const far = daysAhead(province, visit); if (s.date > addDays(localDay(now(), zone), far)) fail(`Please offer times within the next ${far} days.`);
      out.push({ date: s.date, start: s.start, end: s.end });
    }
    if (!out.length) fail('Please offer at least one time.');
    return JSON.stringify(out.slice(0, 3));
  }
  const addItem = (homeId, userId, f) => db.tx(() => {
    const { me } = member(homeId, userId);
    const visit = me.role === 'landlord';
    const urgent = !visit && f.urgent ? 1 : 0;
    if (!ROOMS.includes(f.room)) fail('Please choose where it is.');
    const slots = visit ? readSlots(f.slots ?? [], false, provinceOf(homeId) ?? DEFAULT) : '[]';
    const it = { stage: visit ? 'choose' : 'reply', urgent, home_id: homeId };
    const id = Number(db.run('INSERT INTO items(home_id,kind,title,room,details,urgent,stage,due,slots,created,updated) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
      homeId, visit ? 'visit' : 'repair', text(f.title, 80, 'a short title'), f.room, text(f.details, 2000, 'the details', 0), urgent, it.stage, firstDue(it), slots, now(), now()).lastInsertRowid);
    log({ id }, userId, visit ? 'asked to visit' : 'reported it');
    touch(homeId);
    return id;
  });

  const go = (it, stage, due, more = {}) => {
    const n = { slots: it.slots, slot: it.slot, booked_ref: it.booked_ref, ...more };
    db.run('UPDATE items SET stage=?, due=?, seq=seq+1, slots=?, slot=?, booked_ref=?, updated=? WHERE id=?', stage, due, n.slots, n.slot, n.booked_ref, now(), it.id);
  };
  /** Every step a person can take. `at` lists the stages where it is allowed. */
  const ACTIONS = {
    offer: { role: 'landlord', at: ['reply'], run(it, u, f, note) {
      const slots = readSlots(f.slots ?? [], it.urgent, provinceOf(it.home_id) ?? DEFAULT); settle(it);
      go(it, 'choose', addDays(dayAt(it.home_id), it.urgent ? 1 : CHOOSE_DAYS), { slots }); log(it, u, 'replied and offered times', note); } },
    pick: { role: 'renter', at: ['choose'], run(it, u, f, note) {
      const s = JSON.parse(it.slots)[Number(f.slot)] ?? fail('Please pick one of the offered times.');
      if (`${s.date}T${s.end}` <= localStamp(now(), zoneAt(it.home_id))) fail('That time has passed. Please ask for other times.');
      settle(it); go(it, 'booked', s.date, { slot: JSON.stringify(s), booked_ref: `item:${it.id}:${it.seq + 1}` });
      commit(it.home_id, holder(it.home_id, 'landlord'), 'visit', `visit:${it.id}:${it.seq}`, { kept: true, label: `Visit for ${it.title}` });
      log(it, u, `chose ${fmtSlot(s)}`, note); } },
    others: { role: 'renter', at: ['choose'], run(it, u, f, note) {
      settle(it); go(it, 'reply', replyDue(it.urgent, it.home_id)); log(it, u, 'asked for other times', note); } },
    move: { role: 'landlord', at: ['booked'], run(it, u, f, note) {
      const slots = readSlots(f.slots ?? [], it.urgent, provinceOf(it.home_id) ?? DEFAULT); settle(it);
      go(it, 'choose', addDays(dayAt(it.home_id), it.urgent ? 1 : CHOOSE_DAYS), { slots, slot: null, booked_ref: null }); log(it, u, 'suggested new times', note); } },
    done: { role: 'landlord', at: ['booked'], run(it, u, f, note) {
      settle(it); go(it, 'confirm', addDays(dayAt(it.home_id), CONFIRM_DAYS)); log(it, u, it.kind === 'visit' ? 'said the visit is done' : 'said the repair is done', note); } },
    noaccess: { role: 'landlord', at: ['booked'], run(it, u, f, note) {
      if (dayAt(it.home_id) < it.due) fail('You can say this on or after the day of the visit.');
      db.run('DELETE FROM commitments WHERE ref=?', refOf(it));
      commit(it.home_id, holder(it.home_id, 'renter'), 'access', `access:${it.id}:${it.seq}`, { kept: false, label: `Access for ${it.title} on ${fmtDay(it.due)}`, status: 'claimed' });
      go(it, 'reply', replyDue(it.urgent, it.home_id), { slot: null, booked_ref: null }); log(it, u, "said they couldn't get in", note); } },
    confirm: { role: 'renter', at: ['confirm'], run(it, u, f, note) {
      settle(it); finish(it); commit(it.home_id, u, 'access', `access:${it.id}:${it.seq}`, { kept: true, label: `Access for ${it.title}` });
      go(it, 'closed', null); log(it, u, it.kind === 'visit' ? 'confirmed the visit' : 'confirmed it works', note); } },
    notyet: { role: 'renter', at: ['confirm'], run(it, u, f, note) {
      settle(it); go(it, 'reply', replyDue(it.urgent, it.home_id), { slot: null, booked_ref: null }); log(it, u, 'said it needs another look', note); } },
    withdraw: { at: ['reply', 'choose', 'booked'], run(it, u, f, note, me) {
      if (me.role !== (it.kind === 'visit' ? 'landlord' : 'renter')) fail('Only the person who started this can cancel it.');
      go(it, 'withdrawn', null); log(it, u, 'cancelled it', note); } },
    note: { at: ['reply', 'choose', 'booked', 'confirm'], run(it, u, f, note) { if (!note) fail('Please write a note.'); log(it, u, 'added a note', note); } },
  };
  const act = (homeId, userId, itemId, action, f = {}) => {
    sweep(homeId);
    return db.tx(() => {
      const { me } = member(homeId, userId);
      const it = db.get('SELECT * FROM items WHERE id=? AND home_id=?', itemId, homeId) ?? fail('That request is not available.');
      const a = Object.hasOwn(ACTIONS, action) ? ACTIONS[action] : fail('That step is not available.');
      if (Number(f.seq) !== it.seq || !a.at.includes(it.stage)) fail('This was updated since you opened it. Take a look at the latest version.');
      if (a.role && a.role !== me.role) fail(`It's the ${a.role}'s turn.`);
      a.run(it, userId, f, text(f.note, 1000, 'your note', 0), me);
      touch(homeId);
      return db.get('SELECT * FROM items WHERE id=?', itemId);
    });
  };
  const praise = (homeId, userId, itemId, word) => db.tx(() => {
    const { other } = member(homeId, userId, { both: true });
    if (!PRAISE.includes(word)) fail('Please choose one of the words.');
    if (!db.get("SELECT 1 FROM items WHERE id=? AND home_id=? AND stage='closed'", itemId, homeId)) fail('You can say this once the work is finished.');
    db.run('INSERT OR IGNORE INTO praise(item_id,from_id,to_id,word) VALUES(?,?,?,?)', itemId, userId, other.user_id, word);
    touch(homeId);
  });
  const items = (homeId) => db.all('SELECT * FROM items WHERE home_id=? ORDER BY urgent DESC, due, id DESC', homeId).map((it) => ({
    ...it, slots: JSON.parse(it.slots), slot: it.slot && JSON.parse(it.slot),
    overdue: isOpen(it) && it.due < dayAt(homeId),
    events: db.all('SELECT * FROM events WHERE item_id=? ORDER BY id', it.id),
    files: db.all('SELECT * FROM files WHERE item_id=? ORDER BY id', it.id),
    praise: db.all('SELECT * FROM praise WHERE item_id=?', it.id),
  }));

  // ---- Claims one person makes about the other: these count only if the other agrees ----
  const claimVisit = (homeId, userId, day) => db.tx(() => {
    const { me, other } = member(homeId, userId, { both: true });
    if (me.role !== 'renter') fail('Only the renter can report this.');
    if (!isDay(day) || day > dayAt(homeId) || day < addDays(dayAt(homeId), -30)) fail('Please choose a day in the last 30 days.');
    const ref = `unplanned:${homeId}:${day}`;
    if (db.get('SELECT 1 FROM commitments WHERE ref=?', ref)) fail('That day is already recorded.');
    commit(homeId, other.user_id, 'visit', ref, { kept: false, label: `Visit on ${fmtDay(day)} without an agreed time`, status: 'claimed' });
    touch(homeId);
  });
  const answerCommitment = (homeId, userId, id, action, reason) => db.tx(() => {
    member(homeId, userId, { open: false });
    const c = db.get('SELECT * FROM commitments WHERE id=? AND home_id=? AND kept=0', id, homeId) ?? fail('That entry is not available.');
    const mine = c.user_id === userId;
    if (action === 'reason' && mine) db.run('UPDATE commitments SET reason=? WHERE id=?', text(reason, 200, 'what happened'), id);
    else if (action === 'excuse' && !mine && c.status === 'counted') db.run('UPDATE commitments SET excused=1 WHERE id=?', id);
    else if (action === 'accept' && mine && c.status === 'claimed') db.run("UPDATE commitments SET status='counted' WHERE id=?", id);
    else if (action === 'dispute' && mine && c.status === 'claimed') db.run("UPDATE commitments SET status='disputed' WHERE id=?", id);
    else fail('That step is not available.');
    touch(homeId);
  });
  /** One person's record in a role. Pass a home to see just that home. Only agreed or timed outcomes count. */
  function record(userId, role, homeId = null) {
    const rows = db.all(`SELECT c.* FROM commitments c JOIN members m ON m.home_id=c.home_id AND m.user_id=c.user_id
      WHERE c.user_id=? AND m.role=? AND (? IS NULL OR c.home_id=?) ORDER BY c.at, c.id`, userId, role, homeId, homeId);
    const counted = rows.filter((r) => r.status === 'counted');
    const areas = Object.entries(CATEGORIES[role]).map(([key, name]) => {
      const list = counted.filter((r) => r.category === key);
      return { key, name, list, kept: list.filter((r) => r.kept).length, total: list.length };
    });
    const words = db.all(`SELECT p.word, count(*) n FROM praise p JOIN items i ON i.id=p.item_id JOIN members m ON m.home_id=i.home_id AND m.user_id=p.to_id
      WHERE p.to_id=? AND m.role=? AND (? IS NULL OR i.home_id=?) GROUP BY p.word`, userId, role, homeId, homeId);
    return { areas, open: rows.filter((r) => r.status !== 'counted'), kept: counted.filter((r) => r.kept).length, total: counted.length,
      homes: new Set(counted.map((r) => r.home_id)).size, praise: PRAISE.map((w) => ({ word: w, n: words.find((x) => x.word === w)?.n ?? 0 })) };
  }

  // ---- Rent dates: one person enters the day, the other agrees or suggests another ----
  function rentRows(homeId) {
    const { home, people } = { home: db.get('SELECT * FROM homes WHERE id=?', homeId), people: db.all('SELECT joined FROM members WHERE home_id=?', homeId) };
    if (people.length < 2) return [];
    const start = localDay(Math.max(...people.map((p) => p.joined)), zoneAt(homeId)), out = [];
    let [y, m] = dayAt(homeId).split('-').map(Number);
    for (let i = 0; i < 12; i++) {
      const period = `${y}-${String(m).padStart(2, '0')}`, saved = db.get('SELECT * FROM rents WHERE home_id=? AND period=?', homeId, period);
      const due = saved?.due ?? rentDue(period, home.rent_day);
      if (due >= start || saved) out.push(saved ?? { period, due, paid_on: null, by_id: null, agreed: 0 });
      if (--m === 0) { m = 12; y--; }
    }
    return out;
  }
  const setRent = (homeId, userId, period, day) => db.tx(() => {
    member(homeId, userId, { both: true });
    const r = rentRows(homeId).find((x) => x.period === period) ?? fail('That month is not available.');
    if (r.agreed) fail('You have both already agreed on this month.');
    if (!isDay(day) || day > dayAt(homeId) || day < addDays(r.due, -45)) fail('Please choose the day it was paid.');
    db.run(`INSERT INTO rents(home_id,period,due,paid_on,by_id) VALUES(?,?,?,?,?) ON CONFLICT(home_id,period) DO UPDATE SET paid_on=excluded.paid_on, by_id=excluded.by_id`, homeId, period, r.due, day, userId);
    touch(homeId);
  });
  const agreeRent = (homeId, userId, period, day) => db.tx(() => {
    member(homeId, userId, { both: true });
    const r = db.get('SELECT * FROM rents WHERE home_id=? AND period=? AND agreed=0', homeId, period);
    if (!r || r.by_id === userId || r.paid_on !== day) fail('This was updated since you opened it. Take a look at the latest version.');
    db.run('UPDATE rents SET agreed=1 WHERE home_id=? AND period=?', homeId, period);
    const late = Math.max(0, daysBetween(r.due, r.paid_on));
    commit(homeId, holder(homeId, 'renter'), 'rent', `rent:${homeId}:${period}`, { kept: !late, late, label: `Rent for ${fmtMonth(period)}` });
    touch(homeId);
  });

  // ---- Lease check-in: neither sees the other's answer until both have replied ----
  function lease(homeId, userId) {
    const rows = db.all('SELECT * FROM lease_answers WHERE home_id=?', homeId), both = rows.length === 2;
    const other = rows.find((r) => r.user_id !== userId);
    return { mine: rows.find((r) => r.user_id === userId)?.answer ?? null, both, theirs: both ? other.answer : null, waiting: !!other && !both };
  }
  const answerLease = (homeId, userId, answer) => db.tx(() => {
    const { me } = member(homeId, userId, { both: true });
    if (lease(homeId, userId).both) fail('You have both answered. Start a new check-in to answer again.');
    if (!answer) db.run('DELETE FROM lease_answers WHERE home_id=? AND user_id=?', homeId, userId);
    else if (!Object.hasOwn(LEASE_ANSWERS[me.role], answer)) fail('Please choose one of the answers.');
    else db.run('INSERT INTO lease_answers VALUES(?,?,?) ON CONFLICT DO UPDATE SET answer=excluded.answer', homeId, userId, answer);
    touch(homeId);
  });
  const clearLease = (homeId, userId) => db.tx(() => {
    member(homeId, userId);
    if (!lease(homeId, userId).both) fail('Wait until you have both answered.');
    db.run('DELETE FROM lease_answers WHERE home_id=?', homeId); touch(homeId);
  });

  // ---- Changes to the home's details need both people ----
  const propose = (homeId, userId, f) => db.tx(() => {
    const { home, other } = member(homeId, userId);
    const next = f.close ? { closed: 1 } : { ...homeFields(f), ...(f.province ? { province: checkProvince(f.province) } : {}) };
    const data = Object.fromEntries(Object.entries(next).filter(([k, v]) => home[k] !== v));
    if (!Object.keys(data).length) fail('Nothing is different yet.');
    if (!other) return apply(homeId, data);
    if (data.rent_cents > home.rent_cents && !f.notice) fail(`Rent can only go up after the official written notice. In ${rulesFor(home.province).name}: ${rulesFor(home.province).increase} Tick the box once that is done.`);
    if (db.get('SELECT 1 FROM changes WHERE home_id=? AND by_id<>?', homeId, userId)) fail('Please answer the other suggestion first.');
    db.run('DELETE FROM changes WHERE home_id=?', homeId); // a fresh id, so an old page can't agree to new terms
    db.run('INSERT INTO changes(home_id,by_id,data,at) VALUES(?,?,?,?)', homeId, userId, JSON.stringify(data), now());
    touch(homeId);
  });
  function apply(homeId, data) {
    const allowed = ['label', 'address', 'rent_cents', 'rent_day', 'lease_end', 'closed'];
    for (const k of allowed) if (k in data) db.run(`UPDATE homes SET ${k}=? WHERE id=?`, data[k], homeId);
    if ('province' in data) setProvince(homeId, data.province);
    if ('lease_end' in data) db.run('DELETE FROM lease_answers WHERE home_id=?', homeId);
    touch(homeId);
  }
  const change = (homeId) => { const c = db.get('SELECT * FROM changes WHERE home_id=?', homeId); return c ? { ...c, data: JSON.parse(c.data) } : null; };
  const answerChange = (homeId, userId, id, yes) => db.tx(() => {
    member(homeId, userId);
    const c = change(homeId);
    if (!c || c.id !== Number(id)) fail('This was updated since you opened it. Take a look at the latest version.');
    if (yes && c.by_id === userId) fail('The other person needs to agree to this.');
    if (yes) apply(homeId, c.data);
    db.run('DELETE FROM changes WHERE home_id=?', homeId); touch(homeId);
  });

  // ---- Messages ----
  const addMessage = (homeId, userId, body) => db.tx(() => {
    member(homeId, userId);
    db.run('INSERT INTO messages(home_id,user_id,body,at) VALUES(?,?,?,?)', homeId, userId, text(body, 2000, 'a message'), now()); touch(homeId);
  });
  const messages = (homeId, userId) => {
    const list = db.all('SELECT * FROM (SELECT * FROM messages WHERE home_id=? ORDER BY id DESC LIMIT 200) ORDER BY id', homeId);
    db.run('UPDATE members SET last_read=? WHERE home_id=? AND user_id=?', list.at(-1)?.id ?? 0, homeId, userId);
    return list;
  };
  const unread = (homeId, userId) => db.get('SELECT count(*) n FROM messages g JOIN members m ON m.home_id=g.home_id AND m.user_id=? WHERE g.home_id=? AND g.user_id<>? AND g.id>m.last_read', userId, homeId, userId).n;

  /** Rent dates and the lease check-in waiting on this person. */
  const leaseWaiting = (homeId, userId) => { const l = lease(homeId, userId);
    return db.get('SELECT count(*) n FROM rents WHERE home_id=? AND agreed=0 AND by_id<>?', homeId, userId).n + (l.waiting && !l.mine ? 1 : 0); };
  /** How many things are waiting on this person in a home. */
  function waiting(homeId, userId) {
    const { home, me, other } = view(homeId, userId);
    if (home.closed || !other) return 0;
    const c = change(homeId);
    return db.all('SELECT stage FROM items WHERE home_id=?', homeId).filter((i) => turnRole(i) === me.role).length
      + leaseWaiting(homeId, userId)
      + db.get("SELECT count(*) n FROM commitments WHERE home_id=? AND user_id=? AND status='claimed'", homeId, userId).n
      + (c && c.by_id !== userId ? 1 : 0);
  }

  // ---- Sharing: only the person themselves can create a link, and it ends ----
  function share(userId, role, hidden) {
    if (!CATEGORIES[role]) fail('Please choose a record to share.');
    const keys = Object.keys(CATEGORIES[role]), hide = keys.filter((k) => hidden.includes(k));
    if (hide.length === keys.length) fail('Please choose at least one area to share.');
    if (!db.get('SELECT 1 FROM members WHERE user_id=? AND role=?', userId, role)) fail('You have no record in that role yet.');
    const t = token();
    db.run('INSERT INTO shares(token,user_id,role,hidden,expires) VALUES(?,?,?,?,?)', t, userId, role, JSON.stringify(hide), now() + 14 * 864e5);
    return t;
  }
  const shares = (userId, role) => db.all('SELECT * FROM shares WHERE user_id=? AND role=? AND expires>? ORDER BY id DESC', userId, role, now()).map((s) => ({ ...s, hidden: JSON.parse(s.hidden) }));
  const stopShare = (userId, id) => db.run('DELETE FROM shares WHERE id=? AND user_id=?', id, userId);
  function shared(t) {
    const s = db.get('SELECT s.*, u.name FROM shares s JOIN users u ON u.id=s.user_id WHERE token=? AND expires>?', t, now());
    if (!s) return null;
    for (const h of homesOf(s.user_id)) sweep(h.id);
    const hidden = JSON.parse(s.hidden), r = record(s.user_id, s.role), areas = r.areas.filter((a) => !hidden.includes(a.key));
    const sum = (k) => areas.reduce((n, a) => n + a[k], 0);
    return { name: s.name.split(' ')[0], role: s.role, expires: s.expires, areas, hidden: hidden.map((k) => CATEGORIES[s.role][k]), kept: sum('kept'), total: sum('total'),
      homes: new Set(areas.flatMap((a) => a.list.map((c) => c.home_id))).size, praise: r.praise };
  }

  return { db, now, today, dayAt, zoneAt, checkProvince, choosePlace, homeFields, readSlots, createHome, view, member, homesOf, newInvite, inviteFor, invite, acceptInvite, sweep, addItem, act, praise, items,
    claimVisit, answerCommitment, record, rentRows, setRent, agreeRent, lease, answerLease, clearLease, propose, change, answerChange,
    addMessage, messages, unread, waiting, leaseWaiting, share, shares, stopShare, shared, touch };
}
