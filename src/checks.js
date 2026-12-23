// The move-in and move-out checks: what each person saw in each room, and whether everyone on the lease agrees.
// Nobody can change someone else's words. Once anyone has answered, what was there stays, and once everyone agrees it locks.
import { UserError, text } from './core.js';
import { daysBetween, isDay } from './dates.js';

const fail = (m) => { throw new UserError(m); };
export const KINDS = { in: 'Move-in check', out: 'Move-out check' };
export const STATES = { good: 'Good', worn: 'Some wear', bad: 'Needs attention' };
export const PLACES = ['Kitchen', 'Bathroom', 'Bedroom', 'Living room', 'Entrance and halls', 'Outside and storage', 'Keys, alarms and safety'];
export const PHOTOS = 4;
const MAX_ENTRIES = 200;

export function createChecks(core) {
  const { db, now, member, touch } = core, onLease = { lease: true };
  const get = (id, kind) => db.get('SELECT * FROM checks WHERE home_id=? AND kind=?', id, kind);
  const open = (id, kind) => { const k = get(id, kind) ?? fail("This check hasn't been started yet."); if (k.done) fail('Everyone has agreed on this check, so it can no longer change.'); return k; };
  /** Something changed, so earlier answers no longer cover all of it. Returns the people who had answered. */
  const changed = (id, kind) => { const { seq } = get(id, kind), had = db.all('SELECT user_id FROM check_answers WHERE home_id=? AND kind=? AND seq=?', id, kind, seq).map((a) => a.user_id); db.run('UPDATE checks SET seq=seq+1 WHERE home_id=? AND kind=?', id, kind); touch(id); return had; };
  const entriesOf = (id, kind) => db.all('SELECT e.*, u.name FROM check_entries e JOIN users u ON u.id=e.user_id WHERE home_id=? AND kind=? ORDER BY e.id', id, kind).map((e) => ({ ...e, photos: db.all('SELECT file_id FROM check_photos WHERE entry_id=? ORDER BY file_id', e.id).map((p) => p.file_id) }));

  const answersTo = (k) => db.all('SELECT a.*, u.name FROM check_answers a JOIN users u ON u.id=a.user_id WHERE home_id=? AND kind=? ORDER BY a.at, a.user_id', k.home_id, k.kind).map((a) => ({ ...a, current: a.seq === k.seq }));

  /** Starts a check, or changes the day of one that is open. */
  const start = (id, userId, kind, day) => db.tx(() => {
    member(id, userId, onLease);
    if (!Object.hasOwn(KINDS, kind)) fail('That check is not available.');
    if (!isDay(day) || Math.abs(daysBetween(core.dayAt(id), day)) > 366) fail('Please choose the day you look around together.');
    const k = get(id, kind);
    if (!k) { db.run('INSERT INTO checks(home_id,kind,day,at) VALUES(?,?,?,?)', id, kind, day, now()); touch(id); return { fresh: true, had: [] }; }
    open(id, kind); if (k.day === day) return { had: [] };
    db.run('UPDATE checks SET day=? WHERE home_id=? AND kind=?', day, id, kind); return { had: changed(id, kind) };
  });
  /** One person's view of one room. photos: files already stored, as { key, name, type, size }. */
  const add = (id, userId, kind, f, photos = []) => db.tx(() => {
    member(id, userId, onLease); open(id, kind);
    const named = text(f.room, 40, 'the room'), room = rooms(id, kind).find((r) => r.toLowerCase() === named.toLowerCase()) ?? named;
    if (!Object.hasOwn(STATES, f.state ?? '')) fail('Please choose how it looks.');
    const note = text(f.note, 1000, 'what you see', f.state === 'good' ? 0 : 1);
    if (photos.length > PHOTOS) fail(`You can add up to ${PHOTOS} photos at a time.`);
    if (db.get('SELECT count(*) n FROM check_entries WHERE home_id=? AND kind=?', id, kind).n >= MAX_ENTRIES) fail(`A check can hold up to ${MAX_ENTRIES} notes.`);
    const entry = db.run('INSERT INTO check_entries(home_id,kind,room,state,note,user_id,at) VALUES(?,?,?,?,?,?,?)', id, kind, room, f.state, note, userId, now()).lastInsertRowid;
    for (const p of photos) db.run('INSERT INTO check_photos(file_id,entry_id) VALUES(?,?)', db.run('INSERT INTO files(home_id,user_id,name,type,size,key,at) VALUES(?,?,?,?,?,?,?)', id, userId, p.name, p.type, p.size, p.key, now()).lastInsertRowid, entry);
    return { room, had: changed(id, kind) };
  });
  /** Takes back your own note, as long as nobody has answered with it there. Returns the stored photos to delete. */
  const remove = (id, userId, entryId) => db.tx(() => {
    member(id, userId, onLease);
    const e = db.get('SELECT * FROM check_entries WHERE id=? AND home_id=? AND user_id=?', entryId, id, userId) ?? fail('That note is not available.');
    open(id, e.kind); if (e.kept) fail('Someone has already answered with this note there, so it stays. You can add another note to correct it.');
    const files = db.all('SELECT f.id, f.key FROM files f JOIN check_photos p ON p.file_id=f.id WHERE p.entry_id=?', entryId);
    db.run('DELETE FROM check_photos WHERE entry_id=?', entryId); for (const f of files) db.run('DELETE FROM files WHERE id=?', f.id);
    db.run('DELETE FROM check_entries WHERE id=?', entryId); changed(id, e.kind); return { kind: e.kind, room: e.room, keys: files.map((f) => f.key) };
  });
  const answer = (id, userId, kind, { seq, agree, note }) => db.tx(() => {
    member(id, userId, onLease); const k = open(id, kind);
    if (Number(seq) !== k.seq) fail('This changed after you opened it. Please go back and take another look.');
    if (!entriesOf(id, kind).length) fail('Please add at least one room first.');
    db.run('INSERT INTO check_answers(home_id,kind,user_id,seq,agree,note,at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(home_id,kind,user_id) DO UPDATE SET seq=excluded.seq, agree=excluded.agree, note=excluded.note, at=excluded.at', id, kind, userId, k.seq, agree ? 1 : 0, agree ? '' : text(note, 1000, 'what you see differently'), now());
    db.run('UPDATE check_entries SET kept=1 WHERE home_id=? AND kind=?', id, kind); touch(id);
    const { missing, done } = settle(id, kind); return { missing, done };
  });
  /** Locks the check once both sides are here and everyone on the lease agrees. */
  function settle(id, kind) {
    const k = get(id, kind), people = core.peopleIn(id).filter((p) => p.lease), answers = answersTo(k);
    const said = (p) => answers.find((a) => a.user_id === p.user_id && a.current), missing = people.filter((p) => !said(p));
    if (!k.done && !db.get('SELECT closed FROM homes WHERE id=?', id).closed && !missing.length && new Set(people.map((p) => p.role)).size === 2 && people.every((p) => said(p).agree)) { k.done = now(); db.run('UPDATE checks SET done=? WHERE home_id=? AND kind=?', k.done, id, kind); touch(id); }
    return { ...k, answers, missing };
  }
  const rooms = (id, kind) => [...new Set([...PLACES, ...db.all('SELECT DISTINCT room FROM check_entries WHERE home_id=? AND kind IN (?,?) ORDER BY id', id, kind, 'in').map((r) => r.room)])];
  /** One check as someone on the lease sees it, or null when it hasn't been started. */
  const look = (id, userId, kind) => {
    if (!get(id, kind)) return null;
    const k = db.tx(() => settle(id, kind)), entries = entriesOf(id, kind), mine = k.answers.find((a) => a.user_id === userId && a.current);
    return { ...k, entries, rooms: rooms(id, kind), mine, turn: !k.done && !mine && k.answers.some((a) => a.current) };
  };
  /** Before a home with nobody left in it is deleted. */
  const wipe = (id) => { db.run('DELETE FROM check_photos WHERE entry_id IN (SELECT id FROM check_entries WHERE home_id=?)', id); for (const t of ['check_answers', 'check_entries', 'checks']) db.run(`DELETE FROM ${t} WHERE home_id=?`, id); };
  return { start, add, remove, answer, look, wipe };
}
