// Finding a place: listings, enquiries, viewings, and turning a match into a shared home.
import { UserError, text } from './core.js';
import { addDays, fmtSlot, isDay, localDay, localStamp } from './dates.js';
import { everyday, inCanada, metres, rough } from './geo.js';
import { DEFAULT, FAIR, RULES, rulesFor, shutsOut } from './rules.js';
import { SAMPLES } from './samples.js';

const fail = (m) => { throw new UserError(m); };
/** Neighbourhood names used before listings covered the whole country. They all mean Toronto. */
const TORONTO = ['Downtown', 'Midtown', 'East End', 'West End', 'East York', 'York', 'North York', 'Scarborough', 'Etobicoke'];
/** Refuses wording that plainly turns a group of people away. */
export const fair = (s) => { const found = shutsOut(s); if (found) fail(`"${found}" could turn people away unfairly, so please reword it. ${FAIR}`); return s; };
export const KINDS = ['Apartment', 'Condo', 'House', 'Part of a house', 'Basement apartment', 'Townhouse'];
export const INCLUDED = ['Heat', 'Water', 'Electricity', 'Internet', 'Air conditioning', 'Laundry in the home', 'Laundry in the building', 'Parking', 'Dishwasher', 'Balcony or yard', 'Step-free entrance'];
/** What the person listing says about their right to rent the place out. Nobody checks it. */
export const RIGHTS = { own: 'I own this place', allowed: "The owner agreed that I can rent it out" };
export const REASONS = ['It looks like a scam', "It isn't available or doesn't exist", 'It shuts out or insults a group of people', 'Something else'];
export const MAX_PHOTOS = 8, PAGE = 20, REPLY = 3, SIGNING = 7, CLAIM = 7;
/** Is this place in the city or area someone typed? */
export const inArea = (l, area) => { const q = area.trim().toLowerCase(); return `${l.area} ${l.near}`.toLowerCase().includes(q) || (q === 'toronto' && l.province === DEFAULT && TORONTO.includes(l.area)); };
const FAR = 50000, PINS = 300;
const MAX_OPEN = 5, SHOWN_DAYS = 45, HOLD_AT = 3;
const TURN = { reply: 'landlord', choose: 'renter', offered: 'renter' };
const offerOf = (e) => (typeof e.offer === 'string' ? JSON.parse(e.offer) : e.offer) ?? {};
/** The renter took the offer. Both now sign the lease and confirm the place is rented. */
export const isSigning = (e) => e.stage === 'offered' && Boolean(offerOf(e).agreed);
/** Whose answer is awaited. Both people, while neither has confirmed. */
export const turnsOf = (e) => (isSigning(e) ? ['landlord', 'renter'].filter((r) => !offerOf(e)[r]) : e.stage in TURN ? [TURN[e.stage]] : []);
export const isActive = (e) => e.stage in TURN || e.stage === 'viewing';
const ACTIVE = "('reply','choose','viewing','offered')";

export function createListings(core) {
  const { db, now, today } = core;
  const get = (id) => db.get('SELECT l.*, u.name AS owner FROM listings l JOIN users u ON u.id=l.user_id WHERE l.id=?', id);
  const provinceOf = (id) => db.get('SELECT province FROM listing_places WHERE listing_id=?', id)?.province ?? DEFAULT;
  const zoneOf = (id) => rulesFor(provinceOf(id)).zone;
  /** The date where the place is, for anything with a deadline. */
  const dayOf = (e) => localDay(now(), zoneOf(e.listing_id));
  /** The date in the last province to reach it, so totals never count someone late too soon. */
  const lastDay = () => localDay(now(), RULES.BC.zone);
  const setRight = (id, basis) => db.run('INSERT INTO listing_rights VALUES(?,?,?) ON CONFLICT(listing_id) DO UPDATE SET basis=excluded.basis, at=excluded.at WHERE basis<>excluded.basis', id, Object.hasOwn(RIGHTS, basis ?? '') ? basis : fail('Please confirm that you own this place or are allowed to rent it out.'), now());
  const spotOf = (id) => db.get('SELECT * FROM listing_spots WHERE listing_id=?', id);
  /** Saves the pin. The address itself stays hidden, so this must only ever leave here through `seen` or to someone who may have the address. */
  function setSpot(id, f) {
    if (!f.lat && !f.lng) { db.run('DELETE FROM listing_spots WHERE listing_id=?', id); return; }
    const spot = { lat: Number(f.lat), lng: Number(f.lng) }, old = spotOf(id); if (!inCanada(spot)) fail('That spot is outside Canada. Please find the address again.');
    if (old?.lat !== spot.lat || old.lng !== spot.lng) db.run('INSERT OR REPLACE INTO listing_spots(listing_id,lat,lng) VALUES(?,?,?)', id, spot.lat, spot.lng);
  }
  const pin = (id) => { const s = spotOf(id); return s ? { lat: s.lat, lng: s.lng } : null; };
  /** What anyone may see: a rough area, and what is close to the middle of it. Quiet areas get a wide circle and no list. */
  const seen = (s) => (s ? { ...rough(s, s.wide), wide: Boolean(s.wide), nearby: s.wide || !s.nearby ? null : JSON.parse(s.nearby) } : null);
  /** Looks up what is near places that are new on the map. Until that works, the circle stays wide. */
  async function explore(places, only = 0) {
    for (const s of db.all(`SELECT * FROM listing_spots WHERE nearby IS NULL ${only ? 'AND listing_id=?' : 'LIMIT 20'}`, ...(only ? [only] : []))) {
      try {
        const from = rough(s, false), { busy, closest } = everyday(await places.around(from), from);
        db.run('UPDATE listing_spots SET wide=?, nearby=? WHERE listing_id=? AND lat=? AND lng=?', busy ? 0 : 1, JSON.stringify(closest), s.listing_id, s.lat, s.lng);
      } catch (e) { console.error('Nearby places could not be looked up', e.message); if (!only) return; }
    }
  }
  const parsed = (l) => ({ ...l, ...placed(l), spot: seen(spotOf(l.id)), basis: db.get('SELECT basis FROM listing_rights WHERE listing_id=?', l.id)?.basis ?? null, included: JSON.parse(l.included), sample: Boolean(db.get('SELECT 1 FROM listing_samples WHERE listing_id=?', l.id)), photos: db.all('SELECT id FROM listing_photos WHERE listing_id=? ORDER BY id', l.id).map((p) => p.id) });
  function placed(l) { const province = provinceOf(l.id); return { province, today: localDay(now(), rulesFor(province).zone), where: `${l.area}${province === DEFAULT && TORONTO.includes(l.area) ? ', Toronto' : ''}, ${rulesFor(province).name}` }; }
  const visible = (l) => l.status === 'open' && !l.held && l.expires >= today();
  const owned = (id, userId) => { const l = get(id); return l?.user_id === userId ? l : fail('That listing is not available.'); };
  const live = (l) => (['open', 'offered'].includes(l.status) ? l : fail('This listing has ended.'));

  function fields(f) {
    const title = text(f.title, 60, 'a title'), { rent_cents } = core.homeFields({ label: title, rent: f.rent, rent_day: 1 }), beds = Number(f.bedrooms);
    if (!KINDS.includes(f.kind)) fail('Please choose the kind of place.');
    if (f.bedrooms === '' || !Number.isInteger(beds) || beds < 0 || beds > 5) fail('Please choose the number of bedrooms.');
    if (!isDay(f.available) || f.available > addDays(today(), 365)) fail('Please choose when it is available, within the next year.');
    return { title: fair(title), kind: f.kind, area: text(f.area, 40, 'the city or neighbourhood'), near: text(f.near, 60, 'the nearby place', 0), address: text(f.address, 160, 'the address'), rent_cents, bedrooms: beds, available: f.available,
      included: JSON.stringify(INCLUDED.filter((x) => [f.included ?? []].flat().includes(x))), details: fair(text(f.details, 3000, 'the description', 0)), show_record: f.show_record ? 1 : 0 };
  }
  const publish = (userId, f) => db.tx(() => {
    if (db.get("SELECT count(*) n FROM listings WHERE user_id=? AND status IN ('open','offered') AND id NOT IN (SELECT listing_id FROM listing_samples)", userId).n >= MAX_OPEN) fail(`You can have up to ${MAX_OPEN} listings at once.`);
    const id = insert(userId, f); setRight(id, f.basis); setSpot(id, f); return id;
  });
  const insert = (userId, f) => {
    const n = fields(f), keys = Object.keys(n);
    const id = Number(db.run(`INSERT INTO listings(user_id,expires,created,${keys}) VALUES(?,?,?,${keys.map(() => '?')})`, userId, addDays(today(), SHOWN_DAYS), now(), ...Object.values(n)).lastInsertRowid);
    setPlace(id, f.province); return id;
  };
  const setPlace = (id, p) => db.run('INSERT INTO listing_places VALUES(?,?) ON CONFLICT(listing_id) DO UPDATE SET province=excluded.province', id, core.checkProvince(p));
  const edit = (id, userId, f) => db.tx(() => {
    live(owned(id, userId)); const n = fields(f);
    if (f.province !== provinceOf(id) && db.get(`SELECT 1 FROM enquiries WHERE listing_id=? AND stage IN ${ACTIVE}`, id)) fail('People are already asking about this place, so the province can\'t change. Take it down and list it again.');
    db.run(`UPDATE listings SET ${Object.keys(n).map((k) => `${k}=?`)} WHERE id=?`, ...Object.values(n), id); setPlace(id, f.province); setRight(id, f.basis); setSpot(id, f);
  });
  const renew = (id, userId) => { live(owned(id, userId)); db.run('UPDATE listings SET expires=? WHERE id=?', addDays(today(), SHOWN_DAYS), id); };
  const room = (id, userId) => { live(owned(id, userId)); return MAX_PHOTOS - db.get('SELECT count(*) n FROM listing_photos WHERE listing_id=?', id).n; };
  const addPhoto = (id, userId, key) => { if (room(id, userId) < 1) fail(`A listing can have up to ${MAX_PHOTOS} photos.`); db.run('INSERT INTO listing_photos(listing_id,key) VALUES(?,?)', id, key); };
  function removePhoto(id, userId, photo) {
    owned(id, userId); const p = db.get('SELECT key FROM listing_photos WHERE id=? AND listing_id=?', photo, id) ?? fail('That photo is not available.');
    db.run('DELETE FROM listing_photos WHERE id=?', photo); return p.key;
  }

  /** How often this landlord answered a first message by the date. Silence counts as a miss. */
  function answers(userId) {
    const rows = db.all('SELECT e.first_due, e.answered FROM enquiries e JOIN listings l ON l.id=e.listing_id WHERE l.user_id=? AND e.first_due IS NOT NULL AND (e.answered IS NOT NULL OR e.first_due<?)', userId, lastDay());
    return { kept: rows.filter((r) => r.answered && r.answered <= r.first_due).length, total: rows.length };
  }
  const mark = (e, userId, kind, ref, kept, status = 'counted') => db.run('INSERT OR IGNORE INTO enquiry_marks(enquiry_id,user_id,kind,ref,kept,status,day) VALUES(?,?,?,?,?,?,?)', e.id, userId, kind, ref, kept ? 1 : 0, status, dayOf(e));
  const awaitsRenter = (e) => turnsOf(e).includes('renter') && !isSigning(e);
  /** Notes whether the renter answered by the date. The landlord moving first, in time, says nothing about the renter. */
  const noteAnswer = (e, byRenter) => { if (!awaitsRenter(e)) return; const late = dayOf(e) > e.due; if (byRenter || late) mark(e, e.renter_id, 'answer', String(e.seq), !late); };
  /** How someone has done while finding a place. An unanswered report of a missed viewing counts after a week. */
  function soFar(userId, role) {
    const mine = role === 'renter' ? 'e.renter_id' : 'l.user_id', rows = db.all(`SELECT k.* FROM enquiry_marks k JOIN enquiries e ON e.id=k.enquiry_id JOIN listings l ON l.id=e.listing_id WHERE k.user_id=? AND ${mine}=k.user_id`, userId);
    const counts = (kind) => { const r = rows.filter((k) => k.kind === kind && (k.status === 'counted' || (k.status === 'claimed' && k.day < claimsFrom()))); return { kept: r.filter((k) => k.kept).length, total: r.length }; };
    const a = role === 'renter' ? counts('answer') : answers(userId);
    if (role === 'renter') a.total += db.all("SELECT * FROM enquiries WHERE renter_id=? AND stage IN ('choose','offered') AND due<?", userId, lastDay()).filter(awaitsRenter).length;
    return { answers: a, viewings: counts('viewing') };
  }
  function recordOf(userId, role) { for (const h of core.homesOf(userId)) core.sweep(h.id); return core.record(userId, role); }

  /** One listing as this person may see it, or null. The address is only there once a viewing is booked. */
  function view(id, userId, moderator = false) {
    const l = get(id); if (!l) return null;
    const mine = l.user_id === userId, enquiry = db.get('SELECT * FROM enquiries WHERE listing_id=? AND renter_id=?', id, userId) ?? null;
    if (!mine && !moderator && !(l.status !== 'removed' && enquiry) && !visible(l)) return null;
    if (!mine && !['viewing', 'offered', 'joined'].includes(enquiry?.stage)) delete l.address;
    return { ...parsed(l), exact: l.address !== undefined ? pin(id) : null, mine, enquiry, visible: visible(l), record: l.show_record ? recordOf(l.user_id, 'landlord') : null, answers: l.show_record ? answers(l.user_id) : null };
  }
  function browse({ province = '', area = '', max = '', beds = '', page = 1, near = '' } = {}) {
    const where = ["status='open' AND held=0 AND expires>=?"], a = [today()];
    if (Object.hasOwn(RULES, province)) { where.push('COALESCE((SELECT province FROM listing_places WHERE listing_id=listings.id),?)=?'); a.push(DEFAULT, province); }
    const q = String(area).trim().toLowerCase().slice(0, 60); if (q) { where.push(`(instr(lower(area || ' ' || near),?)>0${q === 'toronto' ? ` OR area IN (${TORONTO.map(() => '?')})` : ''})`); a.push(q, ...(q === 'toronto' ? TORONTO : [])); }
    if (Number(max) > 0) { where.push('rent_cents<=?'); a.push(Math.round(Number(max) * 100)); }
    if (Number(beds) > 0) { where.push('bedrooms>=?'); a.push(Math.floor(Number(beds))); }
    const p = Math.min(500, Math.max(1, Math.floor(Number(page)) || 1)), [lat, lng] = String(near).split(',').map(Number), here = near && inCanada({ lat, lng }) ? { lat, lng } : null;
    // Distances use the rough area too. The real spot would let someone narrow it down by asking from several places.
    let spots = db.all(`SELECT listings.id, title, rent_cents, lat, lng, wide FROM listings JOIN listing_spots ON listing_id=listings.id WHERE ${where.join(' AND ')} ORDER BY listings.id DESC${here ? '' : ` LIMIT ${PINS}`}`, ...a).map(({ wide, ...s }) => ({ ...s, ...rough(s, wide) }));
    if (here) spots = spots.map((s) => ({ ...s, away: metres(here, s) })).filter((s) => s.away <= FAR).sort((x, y) => x.away - y.away);
    const from = (p - 1) * PAGE, rows = here ? spots.slice(from, from + PAGE + 1) : db.all(`SELECT id FROM listings WHERE ${where.join(' AND ')} ORDER BY id DESC LIMIT ? OFFSET ?`, ...a, PAGE + 1, from);
    return { page: p, near: here, more: rows.length > PAGE, pins: spots.slice(0, PINS), list: rows.slice(0, PAGE).map((r) => { const l = parsed(get(r.id)); delete l.address; return { ...l, away: r.away ?? null }; }) };
  }

  /** Places open now in one province, newest first, without their addresses. For matching. */
  const safe = (l) => { const p = parsed(l); delete p.address; return p; };
  const open = (province) => db.all("SELECT l.*, u.name AS owner FROM listings l JOIN users u ON u.id=l.user_id WHERE status='open' AND held=0 AND expires>=? AND COALESCE((SELECT province FROM listing_places WHERE listing_id=l.id),?)=? ORDER BY l.id DESC LIMIT 500", today(), DEFAULT, province).map(safe);
  const openOne = (id) => { const l = get(id); return l && visible(l) ? safe(l) : null; };

  // ---- Enquiries ----
  const say = (e, userId, body, step = 0) => { db.run('INSERT INTO enquiry_messages(enquiry_id,user_id,step,body,at) VALUES(?,?,?,?,?)', e.id, userId, step, body, now()); db.run('UPDATE enquiries SET rev=rev+1 WHERE id=?', e.id); };
  const began = (e) => { const s = e.slot && JSON.parse(e.slot); return Boolean(s) && `${s.date}T${s.start}` <= localStamp(now(), zoneOf(e.listing_id)); };
  const go = (e, stage, more = {}) => {
    const due = stage in TURN ? addDays(dayOf(e), more.days ?? (stage === 'choose' ? 2 : REPLY)) : null, n = { slots: e.slots, slot: isActive({ stage }) || !began(e) ? null : e.slot, offer: null, home_id: e.home_id, ...more };
    db.run('UPDATE enquiries SET stage=?, due=?, seq=seq+1, slots=?, slot=?, offer=?, home_id=? WHERE id=?', stage, due, n.slots, n.slot, n.offer, n.home_id, e.id);
  };
  const answer = (e) => db.run('UPDATE enquiries SET answered=? WHERE id=? AND answered IS NULL', dayOf(e), e.id);
  /** Tells everyone still waiting that the place is gone. */
  const endOthers = (l, body, except = 0) => { for (const e of db.all(`SELECT * FROM enquiries WHERE listing_id=? AND id<>? AND stage IN ${ACTIVE}`, l.id, except)) { answer(e); noteAnswer(e, false); go(e, 'gone'); say(e, l.user_id, body, 1); } };

  const ask = (id, userId, f) => db.tx(() => {
    const l = get(id); if (!l || !visible(l)) fail('This listing has ended.');
    if (l.user_id === userId) fail('This is your own listing.');
    if (db.get('SELECT 1 FROM enquiries WHERE listing_id=? AND renter_id=?', id, userId)) fail('You have already asked about this place.');
    const due = addDays(dayOf({ listing_id: id }), REPLY), slots = core.readSlots(f.slots ?? [], false, provinceOf(id), false), body = text(f.message, 1500, 'a short message', 2);
    const e = { id: Number(db.run("INSERT INTO enquiries(listing_id,renter_id,stage,due,first_due,slots,share_record,created) VALUES(?,?,'reply',?,?,?,?,?)", id, userId, due, due, slots, f.share_record ? 1 : 0, now()).lastInsertRowid) };
    say(e, userId, body); say(e, userId, 'suggested viewing times', 1);
    return e.id;
  });
  const load = (id, userId) => {
    const e = db.get('SELECT e.*, u.name AS renter FROM enquiries e JOIN users u ON u.id=e.renter_id WHERE e.id=?', id), l = e && get(e.listing_id);
    if (!l || ![e.renter_id, l.user_id].includes(userId)) return null;
    return { e, l, role: l.user_id === userId ? 'landlord' : 'renter' };
  };
  const pickSlot = (e, f) => { const s = JSON.parse(e.slots)[Number(f.slot)] ?? fail('Please pick one of the times.'); if (`${s.date}T${s.start}` <= localStamp(now(), zoneOf(e.listing_id))) fail('That time has passed. Please suggest others.'); return s; };
  const book = (e, u, f) => { const s = pickSlot(e, f); go(e, 'viewing', { slot: JSON.stringify(s) }); say(e, u, `booked a viewing for ${fmtSlot(s)}`, 1); };
  const suggest = (stage) => (e, u, f) => { go(e, stage, { slots: core.readSlots(f.slots ?? [], false, provinceOf(e.listing_id), false) }); say(e, u, 'suggested other times', 1); };
  const reopen = (l) => db.run("UPDATE listings SET status='open' WHERE id=? AND status='offered'", l.id);
  const STEPS = {
    accept: { role: 'landlord', at: ['reply'], run: book },
    pick: { role: 'renter', at: ['choose'], run: book },
    offer: { role: 'landlord', at: ['reply', 'viewing'], run: suggest('choose') },
    others: { role: 'renter', at: ['choose', 'viewing'], run: suggest('reply') },
    decline: { role: 'landlord', at: ['reply', 'choose', 'viewing', 'offered'], run(e, u, f, l) { go(e, 'declined'); say(e, u, "said it won't work out this time", 1); if (e.stage === 'offered') reopen(l); } },
    withdraw: { role: 'renter', at: ['reply', 'choose', 'viewing', 'offered'], run(e, u, f, l) {
      if (!e.answered && dayOf(e) <= e.first_due) db.run('UPDATE enquiries SET first_due=NULL WHERE id=?', e.id); // the landlord still had time
      go(e, 'withdrawn'); say(e, u, 'is no longer looking at this place', 1); if (e.stage === 'offered') reopen(l); } },
    rent: { role: 'landlord', at: ['viewing'], run(e, u, f, l) {
      if (l.status === 'offered') fail('You have already offered this place to someone else. Take that offer back first.');
      const { rent_cents, rent_day, lease_end } = core.homeFields({ ...f, label: l.title });
      if (lease_end && lease_end <= dayOf(e)) fail('Please choose a lease end date that is still ahead.');
      go(e, 'offered', { slot: e.slot, offer: JSON.stringify({ rent_cents, rent_day, lease_end }) }); db.run("UPDATE listings SET status='offered' WHERE id=?", l.id); say(e, u, 'offered the place', 1); } },
    retract: { role: 'landlord', at: ['offered'], run(e, u, f, l) { go(e, 'viewing', { slot: e.slot }); reopen(l); say(e, u, 'took the offer back', 1); } },
    agree: { role: 'renter', at: ['offered'], run(e, u) {
      if (isSigning(e)) fail('You have already accepted this offer.');
      go(e, 'offered', { slot: e.slot, offer: JSON.stringify({ ...offerOf(e), agreed: 1 }), days: SIGNING }); say(e, u, 'accepted the offer', 1); } },
    // Either person can go first. The sequence number stays put, so both can confirm at the same moment.
    confirm: { at: ['offered'], run(e, u, f, l, role) {
      const o = offerOf(e);
      if (!o.agreed) fail('The renter needs to accept the offer first.');
      if (o[role]) fail('You have already confirmed. We are waiting for the other person.');
      o[role] = 1; e.offer = JSON.stringify(o); db.run('UPDATE enquiries SET offer=? WHERE id=?', e.offer, e.id); say(e, u, "confirmed it's rented", 1);
      if (turnsOf(e).length) return;
      const home = core.createHome(l.user_id, 'landlord', { ...o, label: l.title, address: l.address, rent: o.rent_cents / 100, province: provinceOf(l.id) });
      core.acceptInvite(core.inviteFor(home).token, e.renter_id);
      go(e, 'joined', { offer: e.offer, home_id: home });
      db.run("UPDATE listings SET status='rented' WHERE id=?", l.id); endOthers(l, 'rented the place to someone else', e.id); } },
  };
  const act = (id, userId, step, f = {}) => db.tx(() => {
    const { e, l, role } = load(id, userId) ?? fail('That conversation is not available.');
    const s = Object.hasOwn(STEPS, step) ? STEPS[step] : fail('That step is not available.');
    if (e.stage === 'joined' && step === 'confirm') return enquiry(id, userId, false); // the other person got there first
    if (s.role && s.role !== role) fail(`Only the ${s.role} can do that.`);
    if (Number(f.seq) !== e.seq || !s.at.includes(e.stage)) fail('This was updated since you opened it. Take a look at the latest version.');
    const note = text(f.note, 1500, 'your message', 0); if (note) say(e, userId, note);
    if (role === 'landlord') answer(e);
    noteAnswer(e, role === 'renter');
    s.run(e, userId, f, l, role);
    return enquiry(id, userId, false);
  });
  // ---- Did the viewing happen? Each person can say whether the other came. ----
  const slotRef = (s) => `${s.date}T${s.start}`;
  function viewingOf(e, me, them) {
    const s = e.slot && JSON.parse(e.slot); if (!s || `${s.date}T${s.end}` > localStamp(now(), zoneOf(e.listing_id))) return null;
    const of = (u) => db.get("SELECT * FROM enquiry_marks WHERE enquiry_id=? AND user_id=? AND kind='viewing' AND ref=?", e.id, u, slotRef(s)) ?? null, my = of(me);
    return { slot: s, ask: !of(them) && s.date >= addDays(dayOf(e), -14), theirs: of(them), claim: my?.status === 'claimed' && my.day >= claimsFrom() ? { ...my, until: addDays(my.day, CLAIM) } : null };
  }
  const answerViewing = (id, userId, answer) => db.tx(() => {
    const { e, l } = load(id, userId) ?? fail('That conversation is not available.'), them = userId === l.user_id ? e.renter_id : l.user_id, v = viewingOf(e, userId, them);
    if (['came', 'missed'].includes(answer) && v?.ask) mark(e, them, 'viewing', slotRef(v.slot), answer === 'came', answer === 'came' ? 'counted' : 'claimed');
    else if (['right', 'wrong'].includes(answer) && v?.claim) db.run('UPDATE enquiry_marks SET status=? WHERE id=?', answer === 'right' ? 'counted' : 'disputed', v.claim.id);
    else fail('That was already answered.');
    db.run('UPDATE enquiries SET rev=rev+1 WHERE id=?', id);
  });
  const message = (id, userId, body) => db.tx(() => {
    const { e, role } = load(id, userId) ?? fail('That conversation is not available.');
    if (!isActive(e)) fail('This conversation has ended.');
    if (role === 'landlord') answer(e);
    say(e, userId, text(body, 1500, 'your message'));
  });
  function enquiry(id, userId, read = true) {
    const x = load(id, userId); if (!x) return null;
    const { e, l, role } = x, messages = db.all('SELECT * FROM enquiry_messages WHERE enquiry_id=? ORDER BY id', id);
    if (read && messages.length) db.run(`UPDATE enquiries SET ${role}_read=? WHERE id=?`, messages.at(-1).id, id);
    if (role === 'renter' && !['viewing', 'offered', 'joined'].includes(e.stage)) delete l.address;
    const other = role === 'renter' ? { id: l.user_id, name: l.owner } : { id: e.renter_id, name: e.renter };
    return { ...e, slots: JSON.parse(e.slots), slot: e.slot && JSON.parse(e.slot), offer: e.offer && JSON.parse(e.offer), listing: parsed(l), role, other, messages, viewing: viewingOf(e, userId, other.id),
      signing: isSigning(e), myTurn: turnsOf(e).includes(role), fresh: messages.at(-1)?.id > e[`${role}_read`], overdue: !!e.due && e.due < dayOf(e), record: role === 'landlord' && e.share_record && isActive(e) ? recordOf(e.renter_id, 'renter') : null };
  }

  const WAITS = `(CASE WHEN l.user_id=? THEN e.stage='reply' OR (e.stage='offered' AND json_extract(e.offer,'$.agreed')=1 AND json_extract(e.offer,'$.landlord') IS NULL)
      ELSE e.stage='choose' OR (e.stage='offered' AND json_extract(e.offer,'$.renter') IS NULL) END
    OR EXISTS(SELECT 1 FROM enquiry_messages m WHERE m.enquiry_id=e.id AND m.user_id<>? AND m.id>CASE WHEN l.user_id=? THEN e.landlord_read ELSE e.renter_read END)
    OR EXISTS(SELECT 1 FROM enquiry_marks k WHERE k.enquiry_id=e.id AND k.user_id=? AND k.status='claimed' AND k.day>=?))`, claimsFrom = () => addDays(lastDay(), -CLAIM);
  const waiting = (u) => db.get(`SELECT count(*) n FROM enquiries e JOIN listings l ON l.id=e.listing_id WHERE (l.user_id=? OR e.renter_id=?) AND ${WAITS}`, u, u, u, u, u, u, claimsFrom()).n;
  /** Everything this person has listed or asked about. */
  function yours(u) {
    const rows = db.all(`SELECT e.*, l.title, l.user_id AS owner_id, r.name AS renter, o.name AS owner, ${WAITS} AS waits FROM enquiries e JOIN listings l ON l.id=e.listing_id JOIN users r ON r.id=e.renter_id JOIN users o ON o.id=l.user_id
      WHERE l.user_id=? OR e.renter_id=? ORDER BY waits DESC, e.id DESC`, u, u, u, u, claimsFrom(), u, u);
    return { asked: rows.filter((r) => r.renter_id === u), listed: db.all('SELECT id FROM listings WHERE user_id=? ORDER BY id DESC', u).map(({ id }) => { const l = parsed(get(id)); return { ...l, visible: visible(l), enquiries: rows.filter((r) => r.listing_id === id) }; }) };
  }
  const close = (id, userId) => db.tx(() => { const l = live(owned(id, userId)); db.run("UPDATE listings SET status='closed' WHERE id=?", id); endOthers(l, 'took the listing down'); });

  // ---- Reports ----
  const report = (id, userId, f) => db.tx(() => {
    const l = view(id, userId); if (!l || l.mine) fail('That listing is not available.');
    if (!REASONS.includes(f.reason)) fail('Please choose a reason.');
    const added = db.run('INSERT OR IGNORE INTO listing_reports(listing_id,user_id,reason,note,at) VALUES(?,?,?,?,?)', id, userId, f.reason, text(f.note, 500, 'the details', 0), now()).changes;
    if (db.get('SELECT count(*) n FROM listing_reports WHERE listing_id=? AND reviewed=0', id).n >= HOLD_AT) db.run('UPDATE listings SET held=1 WHERE id=?', id);
    return Boolean(added);
  });
  const reports = () => db.all("SELECT DISTINCT listing_id id FROM listing_reports r JOIN listings l ON l.id=r.listing_id WHERE r.reviewed=0 AND l.status IN ('open','offered')").map(({ id }) => ({ ...parsed(get(id)), reports: db.all('SELECT * FROM listing_reports WHERE listing_id=? AND reviewed=0', id) }));
  const review = (id, keep) => db.tx(() => {
    const l = get(id) ?? fail('That listing is not available.');
    db.run('UPDATE listing_reports SET reviewed=1 WHERE listing_id=?', id); db.run('UPDATE listings SET held=0 WHERE id=?', id);
    if (!keep) { db.run("UPDATE listings SET status='removed' WHERE id=?", id); endOthers(l, 'no longer has this listing. Good Terms removed it after a report, so please be careful'); }
  });

  const wipe = (e) => { for (const t of ['enquiry_messages', 'enquiry_marks']) db.run(`DELETE FROM ${t} WHERE enquiry_id=?`, e.id); db.run('DELETE FROM enquiries WHERE id=?', e.id); };
  /** Deletes one listing and all that hangs on it. Returns its photo files. */
  function erase(id) {
    db.all('SELECT * FROM enquiries WHERE listing_id=?', id).forEach(wipe); const keys = db.all('SELECT key FROM listing_photos WHERE listing_id=?', id).map((p) => p.key);
    for (const t of ['listing_photos', 'listing_reports', 'listing_samples', 'listing_places', 'listing_rights', 'listing_spots', 'listing_calls', 'listing_passes']) db.run(`DELETE FROM ${t} WHERE listing_id=?`, id);
    db.run('DELETE FROM listings WHERE id=?', id); return keys;
  }
  // ---- Made-up places for testing ----
  const sampleCount = () => db.get('SELECT count(*) n FROM listing_samples').n;
  const addSamples = (userId) => db.tx(() => {
    if (sampleCount()) fail('The sample listings are already there.');
    for (const s of [...SAMPLES].reverse()) {
      const id = insert(userId, { ...s, province: 'ON', available: addDays(today(), s.days), address: 'Sample address, not a real place' });
      db.run('INSERT INTO listing_samples VALUES(?)', id); setSpot(id, s); for (const p of s.photos) db.run('INSERT INTO listing_photos(listing_id,key) VALUES(?,?)', id, `sample:${p}:${id}`);
    }
  });
  const removeSamples = () => db.tx(() => db.all('SELECT listing_id id FROM listing_samples').flatMap(({ id }) => erase(id)));

  /** Removes everything a departing person listed or asked. Returns the photo files to delete. */
  const forget = (userId) => db.tx(() => {
    const keys = [];
    for (const e of db.all('SELECT * FROM enquiries WHERE renter_id=?', userId)) { if (e.stage === 'offered') reopen({ id: e.listing_id }); wipe(e); }
    for (const l of db.all('SELECT id FROM listings WHERE user_id=?', userId)) keys.push(...erase(l.id));
    db.run('DELETE FROM listing_reports WHERE user_id=?', userId);
    return keys;
  });
  const photo = (id) => db.get('SELECT * FROM listing_photos WHERE id=?', id);
  /** Enquiries whose date is today or has passed where the place is. */
  const dueNow = () => db.all(`SELECT e.*, l.title, l.user_id AS owner_id FROM enquiries e JOIN listings l ON l.id=e.listing_id WHERE e.due<=?`, localDay(now(), RULES.NL.zone)).map((e) => ({ ...e, today: dayOf(e), hour: Number(localStamp(now(), zoneOf(e.listing_id)).slice(11, 13)) })).filter((e) => e.due <= e.today);

  return { open, openOne, publish, edit, renew, close, room, addPhoto, removePhoto, photo, view, browse, ask, act, message, enquiry, waiting, yours, report, reports, review, forget, sampleCount, addSamples, removeSamples, explore, soFar, answerViewing, dueNow };
}
