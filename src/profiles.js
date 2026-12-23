// Renter and landlord profiles. "shown" is for people deciding; "hidden" opens up only as two people commit to each other.
import { randomBytes } from 'node:crypto';
import { UserError, text } from './core.js';
import { addDays, isDay } from './dates.js';
import { fair } from './listings.js';

const fail = (m) => { throw new UserError(m); };
export const STAY = ['Less than a year', 'About a year', 'More than a year'];
export const MANAGES = ['I look after it myself', 'A property manager helps me'];
/** Promises with a category are counted in the shared home. */
export const PROMISES = {
  landlord: [['reply', 'Reply to repairs within 3 days, or 1 day if urgent'], ['repair', 'Finish repairs on the day we agree'], ['visit', 'Visit only at times we agree on'], ['talk', 'Talk about changes before they happen'], ['write', 'Put what we agree on in writing']],
  renter: [['rent', 'Pay rent by the due date'], ['reply', 'Answer by the date we agree'], ['access', 'Give access at the times we agree'], ['early', 'Report problems early'], ['notice', 'Give proper notice before moving out']],
};
/** Private details, and when the other person gets to see each one. */
export const PRIVATE = {
  landlord: { agreed: { legal: 'Legal name', phone: 'Phone', email: 'Email', notices: 'Address for notices' }, home: { urgent: 'Urgent repairs', pay: 'How to pay rent' } },
  renter: { agreed: { legal: 'Legal name', phone: 'Phone', email: 'Email', adults: 'Other adults on the lease' }, home: { emergency: 'Emergency contact' } },
};
const LONG = { notices: 160, urgent: 300, pay: 300, emergency: 200, adults: 200, email: 200, legal: 120, phone: 40 };
export const LENGTHS = ['Less than a year', '1 to 2 years', '3 years or more'];
/** What a past landlord is asked about a renter, and a past renter about a landlord. */
export const QUESTIONS = {
  renter: [['rent', 'Was rent usually paid on time?'], ['care', 'Was the home left in good shape?'], ['again', 'Would you rent to them again?']],
  landlord: [['repairs', 'Were repairs usually done?'], ['visits', 'Did they agree on visits with you first?'], ['again', 'Would you rent from them again?']],
};
export const REPLIES = { yes: 'Yes', no: 'No', skip: 'Preferred not to say' };
const isRole = (r) => Object.hasOwn(PROMISES, r);
/** Words everyone can read must not carry a way around the privacy steps. */
export function plain(v, max, what) {
  const s = text(v, max, what, 0);
  if (/\S@\S|https?:|www\.|(\d[\s().+-]*){7}/i.test(s)) fail(`Please leave phone numbers, emails and links out of ${what}. They are shared later, once you both agree.`);
  return s;
}

export function createProfiles(core, listings, { references = false } = {}) {
  const { db, now, today } = core;
  const get = (userId, role) => { const r = db.get('SELECT * FROM profiles WHERE user_id=? AND role=?', userId, role); return r ? { shown: JSON.parse(r.shown), hidden: JSON.parse(r.hidden) } : null; };

  function save(userId, role, f) {
    if (!isRole(role)) fail('Please choose renter or landlord.');
    const picked = [f.promises ?? []].flat(), shown = { promises: PROMISES[role].map(([k]) => k).filter((k) => picked.includes(k)), so_far: f.so_far ? 1 : 0, about: (role === 'landlord' ? fair : String)(plain(f.about, 300, 'the note about you')) }, hidden = {};
    const whole = (v, min, max, what) => { if (!String(v ?? '').trim()) return null; const n = Number(String(v).replace(/[$,\s]/g, '')); return Number.isInteger(n) && n >= min && n <= max ? n : fail(`Please check ${what}.`); };
    const one = (v, list, what) => (!v ? null : list.includes(v) ? v : fail(`Please choose ${what} from the list.`));
    if (role === 'renter') {
      if (f.move_in && (!isDay(f.move_in) || f.move_in > addDays(today(), 730))) fail('Please check the move-in date.');
      Object.assign(shown, { move_in: f.move_in || null, stay: one(f.stay, STAY, 'how long'), budget: whole(f.budget, 1, 99999, 'your budget') });
    } else Object.assign(shown, { homes: whole(f.homes, 1, 9999, 'how many homes you rent out'), since: whole(f.since, 1940, Number(today().slice(0, 4)), 'the year you started'), manages: one(f.manages, MANAGES, 'who looks after it'), choose: fair(plain(f.choose, 300, 'how you choose')) });
    for (const k of Object.keys({ ...PRIVATE[role].agreed, ...PRIVATE[role].home })) hidden[k] = text(f[k], LONG[k], 'that answer', 0);
    if (hidden.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(hidden.email)) fail('Please check the email address.');
    if (hidden.phone && (hidden.phone.match(/\d/g) ?? []).length < 7) fail('Please check the phone number.');
    db.run('INSERT INTO profiles(user_id,role,shown,hidden,updated) VALUES(?,?,?,?,?) ON CONFLICT(user_id,role) DO UPDATE SET shown=excluded.shown, hidden=excluded.hidden, updated=excluded.updated', userId, role, JSON.stringify(shown), JSON.stringify(hidden), now());
  }

  /** What someone deciding may see. Never includes anything private. */
  function card(userId, role) {
    const p = get(userId, role), u = db.get('SELECT name FROM users WHERE id=?', userId); if (!p || !u) return null;
    const ref = reference(userId, role);
    return { role, name: u.name.split(' ')[0], ...p.shown, promises: PROMISES[role].filter(([k]) => p.shown.promises.includes(k)).map(([, t]) => t), soFar: p.shown.so_far ? listings.soFar(userId, role) : null, reference: ref?.shown && ref.answers ? ref : null };
  }
  /** Private details as [label, value]. Callers must first check that the two people have reached that point. */
  function details(userId, role, home = false) {
    const h = get(userId, role)?.hidden ?? {}, at = PRIVATE[role];
    return Object.entries(home ? { ...at.agreed, ...at.home } : at.agreed).filter(([k]) => h[k]).map(([k, label]) => [label, h[k]]);
  }
  /** What one person in a shared home may see of the other side. A roommate who isn't on the lease gets only the number for urgent repairs. */
  function homeDetails(v) {
    if (v.home.closed) return [];
    return v.them.filter((p) => p.lease).map((p) => ({ name: p.name, list: v.me.lease ? details(p.user_id, p.role, true) : details(p.user_id, p.role, true).filter(([label]) => label === PRIVATE.landlord.home.urgent) }));
  }
  /** Has this person filled in what a lease needs? */
  const ready = (userId, role) => { const h = get(userId, role)?.hidden; return Boolean(h?.legal && (h.phone || h.email)); };

  /** Keeps a copy of what each person promised when they joined, so later edits don't change it. Pass a person to keep only theirs. */
  function keep(homeId, only) {
    for (const m of core.peopleIn(homeId).filter((p) => p.lease && (!only || p.user_id === only))) { const p = get(m.user_id, m.role)?.shown.promises; if (p?.length) db.run('INSERT OR IGNORE INTO home_promises(home_id,user_id,list) VALUES(?,?,?)', homeId, m.user_id, JSON.stringify(p)); }
  }
  function promises(homeId, person) {
    const row = db.get('SELECT list FROM home_promises WHERE home_id=? AND user_id=?', homeId, person.user_id); if (!row) return [];
    const list = JSON.parse(row.list), areas = core.record(person.user_id, person.role, homeId).areas;
    return PROMISES[person.role].filter(([k]) => list.includes(k)).map(([k, label]) => { const a = areas.find((x) => x.key === k); return { label, kept: a?.kept, total: a?.total, counted: Boolean(a) }; });
  }

  // ---- One reference, through a private link. Off unless switched on. ----
  function reference(userId, role) { const r = references && db.get('SELECT * FROM profile_references WHERE user_id=? AND role=?', userId, role); return r ? { ...r, answers: r.answers && JSON.parse(r.answers), expired: !r.answers && r.expires <= now() } : null; }
  function askReference(userId, role) {
    if (!references || !isRole(role)) fail('References are not available yet.');
    db.run('INSERT INTO profile_references(user_id,role,token,expires) VALUES(?,?,?,?) ON CONFLICT(user_id,role) DO UPDATE SET token=excluded.token, expires=excluded.expires, answers=NULL, shown=0', userId, role, randomBytes(24).toString('base64url'), now() + 30 * 864e5);
  }
  const asked = (token) => (references && db.get('SELECT r.*, u.name FROM profile_references r JOIN users u ON u.id=r.user_id WHERE r.token=? AND r.answers IS NULL AND r.expires>?', token, now())) || null;
  function answerReference(token, f, byId) {
    const r = asked(token) ?? fail('This link has expired or was already used.');
    if (r.user_id === byId) fail('This link is for the person you asked.');
    if (!LENGTHS.includes(f.length)) fail('Please choose how long the renting lasted.');
    const answers = { length: f.length }; for (const [k] of QUESTIONS[r.role]) answers[k] = Object.hasOwn(REPLIES, f[k] ?? '') ? f[k] : fail('Please answer each question. You can choose not to say.');
    db.run('UPDATE profile_references SET answers=?, token=NULL WHERE user_id=? AND role=?', JSON.stringify(answers), r.user_id, r.role);
    return r;
  }
  const showReference = (userId, role, on) => db.run('UPDATE profile_references SET shown=? WHERE user_id=? AND role=? AND answers IS NOT NULL', on ? 1 : 0, userId, role);
  const dropReference = (userId, role) => db.run('DELETE FROM profile_references WHERE user_id=? AND role=?', userId, role);

  const forget = (userId) => { for (const t of ['profiles', 'profile_references', 'home_promises']) db.run(`DELETE FROM ${t} WHERE user_id=?`, userId); };
  return { references, get, save, card, details, homeDetails, ready, keep, promises, reference, askReference, asked, answerReference, showReference, dropReference, forget };
}
