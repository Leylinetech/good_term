// Openings for a roommate. A renter and a landlord have already agreed on a place, and both agree to show the opening on its listing.
// The landlord agrees to the listing showing it, never to who may live there, and never sees who asked.
import { UserError, text } from './core.js';
import { addDays } from './dates.js';
import { fair } from './listings.js';
import { plain } from './profiles.js';

const fail = (m) => { throw new UserError(m); };
/** How long an opening can show, in days. Counted from the landlord's yes, so both have agreed to the length. */
export const LENGTHS = { 7: '1 week', 14: '2 weeks', 30: '30 days', 60: '60 days', 90: '90 days' };
export const PROBLEMS = ['They made me feel unsafe', 'It looks like a scam', 'They were unfair or insulting about a group of people', 'Something else'];
/** The renter and landlord still have a deal on this place: an accepted offer, or a home the renter still lives in. */
const DEAL = `l.held=0 AND l.status IN ('offered','rented') AND ((e.stage='offered' AND json_extract(e.offer,'$.agreed')=1) OR (e.stage='joined' AND EXISTS(SELECT 1 FROM homes h WHERE h.id=e.home_id AND h.closed=0
  AND (EXISTS(SELECT 1 FROM members m WHERE m.home_id=h.id AND m.user_id=e.renter_id) OR EXISTS(SELECT 1 FROM co_renters m WHERE m.home_id=h.id AND m.user_id=e.renter_id AND m.lease=1 AND m.left_at IS NULL)))))`;
const FROM = 'FROM openings o JOIN enquiries e ON e.id=o.enquiry_id JOIN listings l ON l.id=e.listing_id';
/** Listings with an opening people can see. Takes today's date. */
export const LIVE = `SELECT e.listing_id ${FROM} WHERE o.stage='open' AND o.expires>=? AND ${DEAL}`;
/** What someone browsing would pay: the share for an opening, or the whole rent. */
export const PRICE = `(CASE WHEN status='open' THEN rent_cents ELSE (SELECT o.share_cents ${FROM} WHERE e.listing_id=listings.id AND o.stage='open') END)`;

export function createOpenings(core) {
  const { db, now, today } = core;
  const full = `SELECT o.*, e.listing_id, e.renter_id, e.home_id, e.rev AS seen, l.user_id AS owner_id, l.title, CASE WHEN ${DEAL} THEN 1 ELSE 0 END AS deal ${FROM}`;
  const row = (id) => db.get(`${full} WHERE o.enquiry_id=?`, id);
  const live = (o) => Boolean(o?.deal && o.stage === 'open' && o.expires >= today());
  /** The opening anyone can see on a listing, without who the renter is. */
  const on = (listing) => { const o = db.get(`${full} WHERE e.listing_id=? AND o.stage='open'`, listing); return live(o) ? { enquiry_id: o.enquiry_id, renter_id: o.renter_id, share_cents: o.share_cents, on_lease: o.on_lease, note: o.note, expires: o.expires } : null; };
  const bump = (id) => db.run('UPDATE enquiries SET rev=rev+1 WHERE id=?', id);
  const blocked = (u) => { if (db.get('SELECT 1 FROM opening_blocks WHERE user_id=?', u)) fail("Roommate openings aren't available on your account after a report. Please contact whoever runs Good Terms."); };
  /** The deal as it stands, for one of the two people in it. */
  const deal = (id, u) => { const e = db.get(`SELECT e.*, l.user_id AS owner_id, l.title FROM enquiries e JOIN listings l ON l.id=e.listing_id WHERE e.id=? AND ${DEAL}`, id); return e && [e.renter_id, e.owner_id].includes(u) ? e : fail('You both need to have agreed on this place first.'); };

  /** The renter writes it. Any change goes back to the landlord, so both have always agreed to what is shown. */
  const propose = (id, u, f) => db.tx(() => {
    const e = deal(id, u); if (e.renter_id !== u) fail('Only the renter can start this.'); blocked(u);
    const share = Number(String(f.share ?? '').replace(/[$,\s]/g, '')), rent = JSON.parse(e.offer).rent_cents;
    if (!Number.isInteger(share) || share < 1) fail('Please enter their share in whole dollars, such as 900.'); if (share * 100 > rent) fail("Their share can't be more than the whole rent.");
    if (!['yes', 'no'].includes(f.on_lease)) fail('Please choose whether they would be on the lease.');
    if (!Object.hasOwn(LENGTHS, f.days ?? '')) fail('Please choose how long to show it.');
    const note = fair(plain(f.note, 300, 'the note about living there')); shut(id);
    db.run(`INSERT INTO openings(enquiry_id,stage,share_cents,on_lease,note,days) VALUES(?,'asked',?,?,?,?) ON CONFLICT(enquiry_id) DO UPDATE SET stage='asked', share_cents=excluded.share_cents, on_lease=excluded.on_lease, note=excluded.note, days=excluded.days, expires='', seq=openings.seq+1`, id, share * 100, f.on_lease === 'yes' ? 1 : 0, note, Number(f.days));
    bump(id); return e.owner_id;
  });
  const answer = (id, u, yes, seq) => db.tx(() => {
    const e = deal(id, u), o = row(id); if (e.owner_id !== u || o?.stage !== 'asked' || o.seq !== Number(seq)) fail('This was updated since you opened it. Take a look at the latest version.');
    db.run('UPDATE openings SET stage=?, expires=? WHERE enquiry_id=?', yes ? 'open' : 'no', yes ? addDays(today(), o.days) : '', id); bump(id); return e.renter_id;
  });
  const say = (a, u, body, step = 0) => { db.run('INSERT INTO opening_messages(ask_id,user_id,step,body,at) VALUES(?,?,?,?,?)', a, u, step, body, now()); db.run('UPDATE opening_asks SET rev=rev+1 WHERE id=?', a); };
  /** Takes the opening off the listing, and tells everyone still waiting. */
  function shut(id) {
    const o = db.get("SELECT e.renter_id FROM openings o JOIN enquiries e ON e.id=o.enquiry_id WHERE o.enquiry_id=? AND o.stage IN ('asked','open','no')", id); if (!o) return;
    db.run("UPDATE openings SET stage='closed' WHERE enquiry_id=?", id);
    for (const a of db.all("SELECT id FROM opening_asks WHERE enquiry_id=? AND stage='asked'", id)) { db.run("UPDATE opening_asks SET stage='gone' WHERE id=?", a.id); say(a.id, o.renter_id, 'closed the opening', 1); }
  }
  /** Either person can take it down at any time. */
  const close = (id, u) => db.tx(() => { const e = db.get('SELECT e.*, l.user_id AS owner_id FROM enquiries e JOIN listings l ON l.id=e.listing_id WHERE e.id=?', id); if (!e || ![e.renter_id, e.owner_id].includes(u)) fail('That is not available.'); shut(id); bump(id); return u === e.renter_id ? e.owner_id : e.renter_id; });

  /** Closes openings whose agreed time is over. The renter simply keeps the whole place. Returns who to tell. */
  const sweep = () => db.tx(() => db.all("SELECT o.enquiry_id, e.renter_id, l.title FROM openings o JOIN enquiries e ON e.id=o.enquiry_id JOIN listings l ON l.id=e.listing_id WHERE o.stage='open' AND o.expires<?", today()).map((o) => { shut(o.enquiry_id); bump(o.enquiry_id); return o; }));

  // ---- Asking about an opening. Only the renter and the person asking ever see this. ----
  const ask = (listing, u, f) => db.tx(() => {
    const o = on(listing) ?? fail('This opening has closed.'), l = db.get('SELECT user_id FROM listings WHERE id=?', listing); blocked(u);
    if ([o.renter_id, l.user_id].includes(u)) fail('This is your own place.');
    const old = db.get('SELECT * FROM opening_asks WHERE enquiry_id=? AND user_id=?', o.enquiry_id, u); if (old && old.stage !== 'gone') fail('You have already asked about this opening.');
    if (old) db.run("UPDATE opening_asks SET stage='asked' WHERE id=?", old.id); // it closed before anyone answered, and is open again
    const id = old?.id ?? Number(db.run("INSERT INTO opening_asks(enquiry_id,user_id,stage) VALUES(?,?,'asked')", o.enquiry_id, u).lastInsertRowid);
    say(id, u, text(f.message, 1500, 'a short message', 2)); return { id, to: o.renter_id };
  });
  function load(id, u) {
    const a = db.get('SELECT * FROM opening_asks WHERE id=?', id), o = a && row(a.enquiry_id); if (!o || ![a.user_id, o.renter_id].includes(u)) return null;
    const renter = o.renter_id === u; return { ...a, o, renter, them: renter ? a.user_id : o.renter_id, showing: live(o), talking: a.stage === 'yes' || (a.stage === 'asked' && live(o)) };
  }
  const get = (id, u) => load(id, u) ?? fail('That conversation is not available.');
  const reply = (id, u, yes) => db.tx(() => {
    const a = get(id, u); if (!a.renter || a.stage !== 'asked' || !live(a.o)) fail('That was already answered, or the opening has closed.');
    db.run('UPDATE opening_asks SET stage=? WHERE id=?', yes ? 'yes' : 'no', id); say(id, u, yes ? 'would like to live together' : "said it won't work out this time", 1);
    if (yes) { shut(a.enquiry_id); bump(a.enquiry_id); } return a.them;
  });
  const message = (id, u, body) => db.tx(() => { const a = get(id, u); if (!a.talking) fail('This conversation has ended.'); say(id, u, text(body, 1500, 'your message')); return a.them; });
  const end = (id, u) => db.tx(() => { const a = get(id, u); if (!['asked', 'yes'].includes(a.stage)) fail('This conversation has ended.'); db.run("UPDATE opening_asks SET stage='ended' WHERE id=?", id); say(id, u, 'ended the conversation', 1); return a.them; });
  const nameOf = (u) => db.get('SELECT name FROM users WHERE id=?', u).name.split(' ')[0];
  function talk(id, u, read = true) {
    const a = load(id, u); if (!a) return null; const messages = db.all('SELECT * FROM opening_messages WHERE ask_id=? ORDER BY id', id);
    if (read) db.run(`UPDATE opening_asks SET ${a.renter ? 'renter_read' : 'asker_read'}=? WHERE id=?`, messages.at(-1).id, id);
    return { ...a, name: nameOf(a.them), messages };
  }
  const FRESH = (who) => `EXISTS(SELECT 1 FROM opening_messages m WHERE m.ask_id=a.id AND m.user_id<>? AND m.id>a.${who}_read)`;
  const asks = (id, u) => db.all(`SELECT a.id, a.stage, u.name, ${FRESH('renter')} AS fresh FROM opening_asks a JOIN users u ON u.id=a.user_id WHERE a.enquiry_id=? ORDER BY fresh DESC, a.id DESC`, u, id).map((a) => ({ ...a, name: a.name.split(' ')[0] }));
  /** What one of the two people sees beside their agreement. The landlord never sees who asked. */
  function of(id, u) {
    const o = row(id), ok = Boolean(db.get(`SELECT 1 FROM enquiries e JOIN listings l ON l.id=e.listing_id WHERE e.id=? AND ${DEAL}`, id)); if (!o && !ok) return null;
    return { ...(o ?? { stage: 'closed' }), ok, live: live(o), ended: Boolean(o?.expires && o.expires < today() && ['open', 'closed'].includes(o.stage)), asks: o?.renter_id === u ? asks(id, u) : [] };
  }
  /** Openings this person asked about. */
  const asked = (u) => db.all(`SELECT a.*, l.title, ${FRESH('asker')} AS fresh FROM opening_asks a JOIN enquiries e ON e.id=a.enquiry_id JOIN listings l ON l.id=e.listing_id WHERE a.user_id=? ORDER BY fresh DESC, a.id DESC`, u, u);
  const mine = (listing, u) => db.get("SELECT a.id FROM opening_asks a JOIN enquiries e ON e.id=a.enquiry_id WHERE e.listing_id=? AND a.user_id=? AND a.stage<>'gone' ORDER BY a.id DESC", listing, u)?.id ?? null;
  /** Where a renter can add an opening for the home they live in. */
  const forHome = (home, u) => db.get(`SELECT e.id FROM enquiries e JOIN listings l ON l.id=e.listing_id WHERE e.home_id=? AND e.renter_id=? AND ${DEAL}`, home, u)?.id ?? null;
  /** Openings waiting for this landlord's yes or no. */
  const toAnswer = (u) => db.all(`SELECT e.id, l.title ${FROM} WHERE l.user_id=? AND o.stage='asked' AND ${DEAL}`, u);
  const waiting = (u) => toAnswer(u).length + asked(u).filter((a) => a.fresh).length + db.get(`SELECT count(*) n FROM opening_asks a JOIN enquiries e ON e.id=a.enquiry_id WHERE e.renter_id=? AND ${FRESH('renter')}`, u, u).n;

  // ---- Reports ----
  const report = (id, u, f) => db.tx(() => {
    const a = get(id, u); if (!PROBLEMS.includes(f.reason)) fail('Please choose a reason.');
    db.run('INSERT OR IGNORE INTO opening_reports(ask_id,user_id,reason,note) VALUES(?,?,?,?)', id, u, f.reason, text(f.note, 500, 'the details', 0)); db.run("UPDATE opening_asks SET stage='ended', rev=rev+1 WHERE id=?", id); return a.them;
  });
  const reports = () => db.all('SELECT r.*, a.user_id AS asker_id, a.enquiry_id, e.renter_id FROM opening_reports r JOIN opening_asks a ON a.id=r.ask_id JOIN enquiries e ON e.id=a.enquiry_id WHERE r.reviewed=0').map((r) => { const about = r.asker_id === r.user_id ? r.renter_id : r.asker_id; return { ...r, about_id: about, about: db.get('SELECT name FROM users WHERE id=?', about).name, messages: db.all('SELECT body, user_id=? AS theirs FROM opening_messages WHERE ask_id=? AND step=0 ORDER BY id', about, r.ask_id) }; });
  /** Removing someone closes their openings and keeps them from asking about others. */
  const review = (id, by, remove) => db.tx(() => {
    const r = reports().find((x) => x.ask_id === id && x.user_id === by) ?? fail('That report is not available.'); db.run('UPDATE opening_reports SET reviewed=1 WHERE ask_id=? AND user_id=?', id, by); if (!remove) return;
    db.run('INSERT OR IGNORE INTO opening_blocks VALUES(?)', r.about_id); for (const e of db.all('SELECT id FROM enquiries WHERE renter_id=?', r.about_id)) shut(e.id);
  });

  const drop = (a) => { for (const t of ['opening_messages', 'opening_reports']) db.run(`DELETE FROM ${t} WHERE ask_id=?`, a.id); db.run('DELETE FROM opening_asks WHERE id=?', a.id); };
  /** Clears an enquiry's opening before the enquiry itself is deleted. */
  const wipe = (id) => { db.all('SELECT id FROM opening_asks WHERE enquiry_id=?', id).forEach(drop); db.run('DELETE FROM openings WHERE enquiry_id=?', id); };
  const forget = (u) => { db.all('SELECT id FROM opening_asks WHERE user_id=?', u).forEach(drop); db.run('DELETE FROM opening_blocks WHERE user_id=?', u); };
  return { on, sweep, propose, answer, shut, close, ask, reply, message, end, talk, of, asked, mine, forHome, toAnswer, waiting, report, reports, review, wipe, forget };
}
