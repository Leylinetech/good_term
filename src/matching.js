// Matching: renters with places, landlords with renters who asked to hear from them, and roommates with each other.
// It compares plain facts people typed in, shows the reasons, and never picks, ranks or scores a person.
// Never add anything about who someone is (age, sex, family, origin, religion, health, income or its source), here or as a filter.
import { UserError, text } from './core.js';
import { addDays, daysBetween, isDay } from './dates.js';
import { INCLUDED, fair, inArea } from './listings.js';
import { plain } from './profiles.js';

const fail = (m) => { throw new UserError(m); };
export const SHOWN = 45, MAX_ASKS = 10, RECENT = 14, FEW = 5;
const EARLY = 60, LATE = 14, LIMIT = 24, APART = 45;
export const PLANS = { join: 'Find a place together', room: 'Fill a room where I live' };
/** Ways of living together. "stop" lists pairs of answers that can't work, so those people aren't shown to each other. */
export const HABITS = {
  smoking: { name: 'Smoking or vaping', options: { none: 'Not at home, please', outside: 'Outside only', inside: 'Fine at home' }, stop: [['none', 'inside'], ['outside', 'inside']] },
  pets: { name: 'Pets', options: { have: 'I have a pet', fine: 'Happy with pets', none: 'No pets, please' }, stop: [['have', 'none']] },
  nights: { name: 'Weeknights', options: { early: 'Quiet by 10', late: 'Quiet by midnight', any: "I don't mind" } },
  guests: { name: 'Guests staying over', options: { rarely: 'Rarely', some: 'Now and then', often: 'Often' } },
  tidy: { name: 'Shared spaces', options: { daily: 'Tidy every day', weekly: 'Tidy once a week', relaxed: 'Relaxed about it' } },
};
export const PROBLEMS = ['They made me feel unsafe', 'It looks like a scam', 'They were unfair or insulting about a group of people', 'Something else'];
const agree = (k, a, b) => a === b || (k === 'nights' && [a, b].includes('any')) || (k === 'pets' && [a, b].includes('fine') && ![a, b].includes('none'));
const clash = (a, b) => Object.entries(HABITS).some(([k, h]) => h.stop?.some(([x, y]) => (a[k] === x && b[k] === y) || (a[k] === y && b[k] === x)));

export function createMatching(core, listings) {
  const { db, now, today } = core;
  const row = (table, u) => { const r = db.get(`SELECT * FROM ${table} WHERE user_id=?`, u); return r ? { ...r, ...JSON.parse(r.data), on: r.expires >= today() } : null; };
  const areasOf = (v) => [...new Set(text(v, 130, 'the areas', 0).split(',').map((a) => a.trim()).filter(Boolean))].slice(0, 3).map((a) => fair(plain(text(a, 40, 'each area with at least 3 letters', 3), 40, 'the areas')));
  const dollars = (v, what) => { const n = Number(String(v ?? '').replace(/[$,\s]/g, '')); return Number.isInteger(n) && n > 0 && n < 100000 ? n : fail(`Please enter ${what} in whole dollars, such as 1200.`); };
  const when = (v) => (isDay(v) && v >= today() && v <= addDays(today(), 365) ? v : fail('Please choose a move-in date within the next year.'));

  // ---- Renters and places ----
  const search = (u) => row('searches', u);
  function saveSearch(u, f) {
    const beds = Number(f.beds); if (!Number.isInteger(beds) || beds < 0 || beds > 4) fail('Please choose the number of bedrooms.');
    const data = { province: core.checkProvince(f.province), areas: areasOf(f.areas), max: dollars(f.max, 'the most you want to pay'), beds, move: when(f.move), needs: INCLUDED.filter((x) => [f.needs ?? []].flat().includes(x)) };
    const last = db.get('SELECT COALESCE(max(id),0) n FROM listings').n;
    db.run('INSERT INTO searches(user_id,data,landlords,alerts,alerted,expires) VALUES(?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET data=excluded.data, landlords=excluded.landlords, alerts=excluded.alerts, alerted=excluded.alerted, expires=excluded.expires', u, JSON.stringify(data), f.landlords ? 1 : 0, f.alerts ? 1 : 0, last, addDays(today(), SHOWN));
  }
  const stopSearch = (u) => db.tx(() => { for (const t of ['searches', 'listing_passes']) db.run(`DELETE FROM ${t} WHERE user_id=?`, u); });
  /** Each thing a renter asked for, and whether this place has it. Said in full, so nothing about a match is a mystery. */
  function checks(s, l) {
    const later = (d) => (d > today() ? d : today()), start = later(l.available), move = later(s.move), rent = Math.ceil(l.rent_cents / 100), missing = s.needs.filter((n) => !l.included.includes(n));
    return [
      { ok: rent <= s.max, yes: 'Within your budget', no: `$${(rent - s.max).toLocaleString('en-CA')} a month over your budget`, near: rent <= s.max * 1.1 },
      { ok: l.bedrooms >= s.beds, yes: 'Enough bedrooms', no: 'Fewer bedrooms than you wanted', near: l.bedrooms >= s.beds - 1 },
      { ok: start <= addDays(move, LATE) && daysBetween(start, move) <= EARLY, yes: 'Ready around your date', no: start > move ? 'Ready later than you wanted' : 'Ready much earlier than you wanted', near: Math.abs(daysBetween(start, move)) <= 90 },
      ...(s.areas.length ? [{ ok: s.areas.some((a) => inArea(l, a)), yes: 'In an area you chose', no: 'Outside the areas you chose', near: true }] : []),
      ...(s.needs.length ? [{ ok: !missing.length, yes: 'Has what you need', no: `Doesn't list: ${missing.join(', ').toLowerCase()}`, near: missing.length === 1 }] : []),
    ];
  }
  const full = (c) => c.every((x) => x.ok), nearly = (c) => c.filter((x) => !x.ok).length === 1 && c.every((x) => x.ok || x.near);
  const asked = (id, u) => Boolean(db.get('SELECT 1 FROM enquiries WHERE listing_id=? AND renter_id=?', id, u));
  const passed = (id, u) => Boolean(db.get('SELECT 1 FROM listing_passes WHERE listing_id=? AND user_id=?', id, u));
  /** Places that fit, newest first, then places with one thing off. */
  function places(u, s = search(u), list) {
    if (!s?.on) return { fits: [], close: [] };
    const all = (list ?? listings.open(s.province)).filter((l) => l.user_id !== u && !asked(l.id, u) && !passed(l.id, u)).map((l) => ({ ...l, checks: checks(s, l) }));
    return { fits: all.filter((l) => full(l.checks)).slice(0, LIMIT), close: all.filter((l) => nearly(l.checks)).slice(0, 6) };
  }

  // ---- Landlords and renters. A landlord can invite everyone who fits, but never learns who they are or whether there are any. ----
  const mine = (id, u) => { const l = listings.openOne(id); return l && l.user_id === u && !l.sample ? l : null; };
  const callOf = (id) => db.get('SELECT * FROM listing_calls WHERE listing_id=?', id) ?? null;
  const wanting = (l) => db.all('SELECT * FROM searches WHERE landlords=1 AND expires>=? AND user_id<>?', today(), l.user_id).map((r) => ({ ...r, ...JSON.parse(r.data) }))
    .filter((s) => s.province === l.province && full(checks(s, l)) && !asked(l.id, s.user_id) && !passed(l.id, s.user_id));
  /** This landlord's open places. "many" is all they learn about demand: fewer than a handful could point to one person. */
  const renters = (u) => db.all("SELECT id FROM listings WHERE user_id=? AND status='open' ORDER BY id DESC", u).flatMap(({ id }) => { const l = mine(id, u); return l ? [{ ...l, call: callOf(id), many: wanting(l).length >= FEW }] : []; });
  /** Invites everyone who fits now, and anyone who fits later while the listing is open. Returns who asked for email. */
  const call = (id, u, f) => db.tx(() => {
    const l = mine(id, u) ?? fail('That listing is not available.'), note = fair(plain(f.note, 300, 'your message'));
    db.run('INSERT INTO listing_calls VALUES(?,?,?) ON CONFLICT(listing_id) DO UPDATE SET note=excluded.note', id, note, now());
    return wanting(l).filter((s) => s.alerts).map((s) => db.get('SELECT id, name, email FROM users WHERE id=?', s.user_id));
  });
  const uncall = (id, u) => { mine(id, u) ?? fail('That listing is not available.'); db.run('DELETE FROM listing_calls WHERE listing_id=?', id); };
  /** Invitations a renter chose to receive. */
  function invites(u, s = search(u)) {
    if (!s?.on || !s.landlords) return [];
    return db.all('SELECT * FROM listing_calls ORDER BY at DESC').flatMap((i) => { const l = listings.openOne(i.listing_id); return l && l.user_id !== u && l.province === s.province && !asked(l.id, u) && !passed(l.id, u) && full(checks(s, l)) ? [{ ...l, checks: checks(s, l), note: i.note }] : []; });
  }
  const pass = (u, id) => { if (listings.openOne(id)) db.run('INSERT OR IGNORE INTO listing_passes VALUES(?,?)', id, u); };

  // ---- Roommates. Nobody has a name until both people say yes. ----
  const card = (u) => row('roommate_cards', u);
  function saveCard(u, f) {
    if (!Object.hasOwn(PLANS, f.plan ?? '')) fail('Please choose what you are looking for.');
    if (f.plan === 'room' && !f.allowed) fail('Please confirm that you live there and may have a roommate.');
    if (!f.agree) fail('Please tick the box to be shown to people who fit.');
    const areas = areasOf(f.areas); if (!areas.length) fail('Please enter at least one city or area.');
    const data = { plan: f.plan, province: core.checkProvince(f.province), areas, share: dollars(f.share, 'the share of the rent'), move: when(f.move), about: fair(plain(f.about, 300, 'the note about living together')) };
    for (const [k, h] of Object.entries(HABITS)) data[k] = Object.hasOwn(h.options, f[k] ?? '') ? f[k] : fail(`Please choose an answer for "${h.name.toLowerCase()}".`);
    db.run('INSERT INTO roommate_cards(user_id,data,expires) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET data=excluded.data, expires=excluded.expires', u, JSON.stringify(data), addDays(today(), SHOWN));
  }
  /** Stops showing someone right away. Conversations both people agreed to carry on, and unanswered hellos are kept so that nothing gives away a quiet no. */
  const stopCard = (u) => db.run('DELETE FROM roommate_cards WHERE user_id=?', u);
  const near = (a, b) => a.some((x) => b.some((y) => { const [p, q] = [x.toLowerCase(), y.toLowerCase()]; return p.includes(q) || q.includes(p); }));
  function fits(a, b) {
    if (a.province !== b.province || !near(a.areas, b.areas) || Math.abs(daysBetween(a.move, b.move)) > APART || clash(a, b)) return false;
    if (a.plan === 'room' && b.plan === 'room') return false;
    const [room, other] = a.plan === 'room' ? [a, b] : [b, a]; return room.plan !== 'room' || room.share <= other.share;
  }
  const compare = (a, b) => ({ same: Object.keys(HABITS).filter((k) => agree(k, a[k], b[k])), talk: Object.keys(HABITS).filter((k) => !agree(k, a[k], b[k])) });
  const ends = (x, y) => (x < y ? [x, y] : [y, x]);
  const pairOf = (x, y) => db.get('SELECT * FROM roommate_pairs WHERE a_id=? AND b_id=?', ...ends(x, y));
  /** The parts of a card the other person sees. No name, and no account number. */
  const shown = (c, me) => ({ key: c.key, plan: c.plan, province: c.province, areas: c.areas, share: c.share, move: c.move, about: c.about, habits: Object.fromEntries(Object.keys(HABITS).map((k) => [k, c[k]])), ...(me ? compare(me, c) : { same: [], talk: [] }) });
  const all = () => db.all('SELECT * FROM roommate_cards WHERE expires>=?', today()).map((r) => ({ key: r.key, user_id: r.user_id, ...JSON.parse(r.data) }));
  /** Everyone who fits, those who live most alike first, then whoever joined first. */
  function roommates(u) {
    const me = card(u); if (!me?.on) return [];
    return all().filter((c) => c.user_id !== u && fits(me, c) && !pairOf(u, c.user_id)).map((c) => shown(c, me)).sort((x, y) => y.same.length - x.same.length || x.key - y.key).slice(0, LIMIT);
  }
  /** Counts every recent hello, answered or not. A smaller number would give away that someone said no. */
  const sent = (u) => db.get('SELECT count(*) n FROM roommate_pairs WHERE by_id=? AND at>?', u, now() - RECENT * 864e5).n;
  const hello = (u, key) => db.tx(() => {
    const me = card(u), c = all().find((x) => x.key === key); if (!me?.on || !c || c.user_id === u || !fits(me, c)) fail('That person is no longer looking.');
    const p = pairOf(u, c.user_id); if (p) { if (p.stage === 'asked' && p.by_id !== u) return answer(p.id, u, true); fail('You have already said hello.'); }
    if (sent(u) >= MAX_ASKS) fail(`You can say hello to ${MAX_ASKS} people every ${RECENT} days. Give people a little time to answer.`);
    const id = Number(db.run("INSERT INTO roommate_pairs(a_id,b_id,by_id,stage,at) VALUES(?,?,?,'asked',?)", ...ends(u, c.user_id), u, now()).lastInsertRowid);
    return { id, to: c.user_id, talking: false };
  });
  const load = (id, u) => { const p = db.get('SELECT * FROM roommate_pairs WHERE id=?', id); return p && [p.a_id, p.b_id].includes(u) ? { ...p, them: p.a_id === u ? p.b_id : p.a_id, side: p.a_id === u ? 'a' : 'b' } : null; };
  /** A no is kept quietly. The person who asked only ever sees that there's no answer yet. */
  const answer = (id, u, yes) => db.tx(() => {
    const p = load(id, u); if (!p || p.stage !== 'asked' || p.by_id === u) fail('That was already answered.');
    if (yes && !(card(u)?.on && card(p.them)?.on)) fail('That person is no longer looking.');
    db.run('UPDATE roommate_pairs SET stage=?, rev=rev+1 WHERE id=?', yes ? 'talking' : 'no', id); return { id, to: p.them, talking: yes };
  });
  /** People who said hello to this person, and how many of their own hellos are waiting. */
  function hellos(u) {
    const me = card(u), cards = me?.on ? all() : [];
    return { in: db.all("SELECT * FROM roommate_pairs WHERE stage='asked' AND by_id<>? AND (a_id=? OR b_id=?) ORDER BY id", u, u, u).flatMap((p) => { const c = cards.find((x) => x.user_id === p.by_id); return c ? [{ id: p.id, ...shown(c, me) }] : []; }),
      out: sent(u) };
  }
  function pair(id, u, read = true) {
    const p = load(id, u); if (!p || !['talking', 'ended'].includes(p.stage)) return null;
    const messages = db.all('SELECT * FROM roommate_messages WHERE pair_id=? ORDER BY id', id), c = all().find((x) => x.user_id === p.them), me = card(u);
    if (read && messages.length) db.run(`UPDATE roommate_pairs SET ${p.side}_read=? WHERE id=?`, messages.at(-1).id, id);
    return { ...p, name: db.get('SELECT name FROM users WHERE id=?', p.them).name.split(' ')[0], messages, card: c ? shown(c, me?.on ? me : null) : null, places: p.stage === 'talking' && c && me?.on ? together(u, p.them, me, c) : [] };
  }
  /** Places two people could take together, on what they'd each pay. Uses only what both cards already show. */
  function together(u, them, a, b) {
    if (a.plan !== 'join' || b.plan !== 'join') return [];
    const s = { province: a.province, areas: [...new Set([...a.areas, ...b.areas])], max: a.share + b.share, beds: 2, move: a.move > b.move ? a.move : b.move, needs: [] };
    return listings.open(s.province).filter((l) => ![u, them].includes(l.user_id)).map((l) => ({ ...l, checks: checks(s, l) })).filter((l) => full(l.checks)).slice(0, 6);
  }
  const talks = (u) => db.all(`SELECT p.id, p.stage, n.name, EXISTS(SELECT 1 FROM roommate_messages m WHERE m.pair_id=p.id AND m.user_id<>? AND m.id>CASE WHEN p.a_id=? THEN p.a_read ELSE p.b_read END) AS fresh
    FROM roommate_pairs p JOIN users n ON n.id=CASE WHEN p.a_id=? THEN p.b_id ELSE p.a_id END WHERE p.stage='talking' AND (p.a_id=? OR p.b_id=?) ORDER BY fresh DESC, p.id DESC`, u, u, u, u, u).map((p) => ({ ...p, name: p.name.split(' ')[0] }));
  const say = (id, u, body) => db.tx(() => {
    const p = load(id, u); if (p?.stage !== 'talking') fail('This conversation has ended.');
    db.run('INSERT INTO roommate_messages(pair_id,user_id,body,at) VALUES(?,?,?,?)', id, u, text(body, 1500, 'your message'), now()); db.run('UPDATE roommate_pairs SET rev=rev+1 WHERE id=?', id); return p.them;
  });
  const end = (id, u) => { const p = load(id, u); if (p?.stage !== 'talking') fail('This conversation has ended.'); db.run("UPDATE roommate_pairs SET stage='ended', rev=rev+1 WHERE id=?", id); };
  /** Ends the conversation too, and keeps it for the moderator to read. */
  const report = (id, u, f) => db.tx(() => {
    const p = load(id, u); if (!p || !['talking', 'ended'].includes(p.stage)) fail('That conversation is not available.');
    if (!PROBLEMS.includes(f.reason)) fail('Please choose a reason.');
    db.run('INSERT OR IGNORE INTO roommate_reports(pair_id,user_id,reason,note,at) VALUES(?,?,?,?,?)', id, u, f.reason, text(f.note, 500, 'the details', 0), now()); db.run("UPDATE roommate_pairs SET stage='ended', rev=rev+1 WHERE id=?", id);
  });
  const reports = () => db.all('SELECT r.*, p.a_id, p.b_id FROM roommate_reports r JOIN roommate_pairs p ON p.id=r.pair_id WHERE r.reviewed=0').map((r) => { const about = r.a_id === r.user_id ? r.b_id : r.a_id;
    return { ...r, about: db.get('SELECT name FROM users WHERE id=?', about).name, messages: db.all('SELECT m.body, m.user_id=? AS theirs FROM roommate_messages m WHERE pair_id=? ORDER BY id', about, r.pair_id) }; });
  /** Removing someone takes their card down and keeps them from making another. */
  const review = (pair, by, remove) => db.tx(() => {
    const r = reports().find((x) => x.pair_id === pair && x.user_id === by) ?? fail('That report is not available.'), about = r.a_id === by ? r.b_id : r.a_id;
    db.run('UPDATE roommate_reports SET reviewed=1 WHERE pair_id=? AND user_id=?', pair, by); if (remove) { stopCard(about); db.run('INSERT OR IGNORE INTO roommate_blocks VALUES(?,?)', about, now()); }
  });
  const blocked = (u) => Boolean(db.get('SELECT 1 FROM roommate_blocks WHERE user_id=?', u));

  const waiting = (u) => hellos(u).in.length + talks(u).filter((t) => t.fresh).length + invites(u).length;
  /** People who asked for email, with what is new since their last one. Samples are never sent. */
  const alerts = () => { const lists = {}, open = (p) => (lists[p] ??= listings.open(p)); return db.all('SELECT s.user_id, s.alerted, u.name, u.email FROM searches s JOIN users u ON u.id=s.user_id WHERE alerts=1 AND expires>=? AND u.email IS NOT NULL', today()).flatMap((r) => { const s = search(r.user_id), found = places(r.user_id, s, open(s.province)).fits.filter((l) => l.id > r.alerted && !l.sample); return found.length ? [{ ...r, province: s.province, count: found.length, last: Math.max(...found.map((l) => l.id)) }] : []; }); };
  const alerted = (u, last) => db.run('UPDATE searches SET alerted=? WHERE user_id=?', last, u);

  const dropPair = (id) => { for (const t of ['roommate_messages', 'roommate_reports']) db.run(`DELETE FROM ${t} WHERE pair_id=?`, id); db.run('DELETE FROM roommate_pairs WHERE id=?', id); };
  const forget = (u) => db.tx(() => { for (const p of db.all('SELECT id FROM roommate_pairs WHERE a_id=? OR b_id=?', u, u)) dropPair(p.id); for (const t of ['searches', 'listing_passes', 'roommate_cards', 'roommate_blocks']) db.run(`DELETE FROM ${t} WHERE user_id=?`, u); });
  return { search, saveSearch, stopSearch, places, renters, call, uncall, invites, pass, card, saveCard: (u, f) => (blocked(u) ? fail("Roommate matching isn't available on your account after a report. Please contact whoever runs Good Terms.") : saveCard(u, f)), stopCard, roommates, hello, answer, hellos, pair, talks, say, end, report, reports, review, waiting, alerts, alerted, forget };
}
