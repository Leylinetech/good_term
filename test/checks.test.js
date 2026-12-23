import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RULES, checkRules } from '../src/rules.js';
import { setup } from './people.js';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, 8, 0x45, 0x78, 0x69, 0x66, 0, 0, 0xff, 0xdb, 0, 3, 0, 0xff, 0xda, 0, 2, 1, 2, 3, 0xff, 0xd9]);
const link = (t) => t.match(/\/invite\/[\w-]+/)?.[0], bad = /undefined|\[object|NaN/;
async function started(kind = 'in') {
  const s = setup(), { d, m, home } = await s.pair(), id = Number(home.split('/').pop()), at = `${home}/check/${kind}`, idOf = (n) => s.db.get('SELECT id FROM users WHERE name=?', n).id;
  await d.post(at, { day: s.core.today() });
  const seq = (k = kind) => s.db.get('SELECT seq FROM checks WHERE home_id=? AND kind=?', id, k).seq, note = (p, room, state, text = '', k = kind) => p.post(`${home}/check/${k}/rooms`, { room, state, note: text });
  const say = (p, a, f = {}, k = kind) => p.post(`${home}/check/${k}/${a}`, { seq: seq(k), ...f }), done = (k = kind) => Boolean(s.db.get('SELECT done FROM checks WHERE home_id=? AND kind=?', id, k).done);
  const withPhotos = (p, bodies, f = {}) => { const x = new FormData(); for (const [k, v] of Object.entries({ room: 'Kitchen', state: 'worn', note: 'Chipped tile', ...f })) x.set(k, v); for (const b of bodies) x.append('photos', new File([b], 'a.jpg')); return p.post(`${at}/rooms`, x); };
  return { ...s, d, m, home, id, at, idOf, seq, note, say, done, withPhotos };
}

test('both add what they see, and it locks once both agree', async () => {
  const s = await started(), { d, m, at, home } = s;
  assert.ok(s.sent.some((x) => x.to === 'maya@example.test' && /move-in check to do together/i.test(x.subject) && x.body.includes(`${home}/check/in`)));
  assert.equal((await s.say(d, 'agree')).status, 400, 'nothing to agree on yet');
  await s.note(d, 'Kitchen', 'good'); await s.note(m, 'kitchen', 'worn', 'Scratch on <b>counter</b>'); await s.note(m, 'Second bedroom', 'bad', 'Window will not lock');
  let page = (await d.get(at)).text; assert.match(page, /Scratch on &#60;b&#62;counter/); assert.match(page, /Second bedroom/); assert.doesNotMatch(page, bad); assert.equal((page.match(/<h3>Kitchen<\/h3>/gi) ?? []).length, 1);
  const old = s.seq(); await s.say(m, 'agree'); assert.ok(!s.done()); const front = (await d.get(home)).text; assert.match(front, /Maya has answered/); assert.match(front, /1 for you/); assert.doesNotMatch(front, /Nothing is waiting on you/); assert.doesNotMatch((await m.get(home)).text, /1 for you/);
  await s.note(d, 'Bathroom', 'good', 'Freshly painted'); assert.equal((await d.post(`${at}/agree`, { seq: old })).status, 400, 'an old page cannot be agreed to');
  assert.match((await m.get(at)).text, /before the latest changes/); assert.ok(s.sent.some((x) => x.to === 'maya@example.test' && /has changed/.test(x.subject)));
  await s.say(d, 'agree'); assert.ok(!s.done(), 'Maya has to answer again'); await s.say(m, 'agree'); assert.ok(s.done());
  page = (await m.get(at)).text; assert.match(page, /Everyone agreed/); assert.match(page, /Daniel<\/b> agreed on January 11, 2027/); assert.match(page, /Maya \(you\)/); assert.doesNotMatch(page, /Add what you see|Take this back|Living room/);
  for (const r of [await s.note(d, 'Kitchen', 'bad', 'Late'), await s.say(d, 'differ', { note: 'No' }), await d.post(at, { day: '2027-01-12' })]) assert.equal(r.status, 400);
});

test('seeing it differently keeps both views, and nobody can change the other\'s words', async () => {
  const s = await started(), { d, m, at, home } = s, del = (p, n) => p.post(`${home}/check/notes/${n}/delete`);
  await s.note(d, 'Kitchen', 'good'); await s.note(d, 'Bathroom', 'good'); await s.note(m, 'Bedroom', 'worn', 'Marks');
  assert.equal((await del(m, 1)).status, 400); assert.equal((await del(d, 1)).status, 303); assert.equal((await s.say(m, 'differ')).status, 400, 'it asks what is different');
  await s.say(m, 'differ', { note: 'The bathroom tap leaks' }); await s.say(d, 'agree'); assert.ok(!s.done()); assert.match((await d.get(at)).text, /tap leaks[^]*don(&#39;|')t all agree yet/);
  assert.equal((await del(d, 2)).status, 400, 'what was answered stays'); assert.equal((await del(m, 3)).status, 400); assert.equal(s.core.waiting(s.id, s.idOf('Daniel')), 0);
  await s.say(m, 'agree'); assert.ok(s.done(), 'someone can come round');
  for (const f of [{ room: '', state: 'good' }, { room: 'Kitchen', state: '' }, { room: 'Kitchen', state: 'worn' }, { room: 'x'.repeat(41), state: 'good' }]) assert.equal((await d.post(at.replace('/in', '/out') + '/rooms', f)).status, 400);
});

test('photos stay between the people on the lease, without hidden details', async () => {
  const s = await started(), { d, m, at, home } = s; await s.withPhotos(m, [JPEG, JPEG]);
  const page = (await d.get(at)).text, src = page.match(/\/h\/\d+\/files\/\d+/)[0], got = await d.get(src); assert.equal(got.status, 200); assert.equal(got.headers.get('content-type'), 'image/jpeg'); assert.doesNotMatch(got.text, /Exif/);
  assert.doesNotMatch((await d.get(`${home}/lease`)).text, /Kitchen photo/, 'not mixed in with shared files');
  const out = s.person(); await out.post('/signup', { name: 'Eve', email: 'eve@example.test', password: 'long enough 1' }); for (const p of [src, at]) assert.equal((await out.get(p)).status, 404);
  const n = () => s.db.get('SELECT count(*) n FROM files').n; assert.equal(n(), 2); assert.equal((await s.withPhotos(m, [Buffer.from('not a photo')])).status, 400); assert.equal((await s.withPhotos(m, [JPEG], { note: '' })).status, 400); assert.equal((await s.withPhotos(m, Array(5).fill(JPEG))).status, 400); assert.equal(n(), 2);
  const { key } = s.db.get('SELECT key FROM files'); assert.ok(await s.files.get(key)); await m.post(`${home}/check/notes/1/delete`); assert.equal(n(), 0); assert.ok(!(await s.files.get(key)));
});

test('everyone on the lease agrees, and a roommate who is not on it has no part', async () => {
  const s = await started(), { d, m, home, at } = s, p = {};
  for (const [name, on] of [['Lee', 'yes'], ['Sam', 'no']]) { await m.post(`${home}/changes`, { add: '1', name, on_lease: on }); for (const q of [d, p.Lee]) { const yes = q && (await q.get(home)).text.match(/\/h\/\d+\/changes\/\d+\/yes/)?.[0]; if (yes) await q.post(yes); }
    const to = link((await m.get(home)).text); p[name] = s.person(); await p[name].post('/signup', { name, email: `${name.toLowerCase()}@example.test`, password: 'long enough 3', next: to }); await p[name].post(to); }
  await s.note(m, 'Kitchen', 'good'); assert.equal((await p.Sam.get(at)).status, 404); assert.equal((await s.note(p.Sam, 'Kitchen', 'good')).status, 404); assert.doesNotMatch((await p.Sam.get(home)).text, /check\/in/);
  await s.say(d, 'agree'); await s.say(m, 'agree'); assert.ok(!s.done()); assert.match((await m.get(at)).text, /Waiting for Lee/); await p.Lee.post(`${home}/leave`); assert.match((await m.get(at)).text, /Everyone agreed/, 'it finishes when the last person waiting has left');
});

test('the move-out check shows what was agreed at the start', async () => {
  const s = await started(), { d, m, home, at } = s, out = `${home}/check/out`; await s.note(d, 'Kitchen', 'good', 'New counter'); await s.note(d, 'Bedroom', 'worn', 'Old carpet'); await s.say(d, 'agree'); await s.say(m, 'agree');
  s.days(100); await d.post('/login', { email: 'daniel@example.test', password: 'long enough 1' }); await m.post('/login', { email: 'maya@example.test', password: 'long enough 2' }); assert.doesNotMatch((await m.get(home)).text, /check\/(in|out)/, 'quiet in between'); assert.match((await m.get(`${home}/lease`)).text, /Move-in check<\/b><span class="small">Everyone agreed/);
  await m.post(out, { day: s.core.today() }); await s.note(m, 'Kitchen', 'worn', 'Small stain', 'out'); const page = (await d.get(out)).text; assert.match(page, /Moving in<\/h4>[^]*New counter[^]*Moving out<\/h4>[^]*Small stain/); assert.match(page, /Old carpet/); assert.doesNotMatch(page, bad); assert.doesNotMatch((await d.get(at)).text, /Small stain/);
  await d.post(`${home}/changes`, { close: '1' }); await m.post((await m.get(home)).text.match(/\/h\/\d+\/changes\/\d+\/yes/)[0]); assert.equal((await s.note(d, 'Bedroom', 'good', '', 'out')).status, 400); assert.match((await d.get(out)).text, /Not agreed by everyone/); assert.match((await d.get(at)).text, /Everyone agreed/);
});

test('one person can start alone, and leaving takes everything with them', async () => {
  const s = setup(), d = s.person(); await d.post('/signup', { name: 'Dan', email: 'dan@example.test', password: 'long enough 1' });
  const home = (await d.post('/homes/new', { role: 'landlord', province: 'BC', label: 'Suite', rent: '2000', rent_day: '1', lease_end: '' })).to, at = `${home}/check/in`; assert.match((await d.get(home)).text, /Start the move-in check/);
  for (const day of ['', '2030-01-01', 'soon']) assert.equal((await d.post(at, { day })).status, 400); assert.match((await d.get(at)).text, /RTB-27/);
  await d.post(at, { day: s.core.today() }); const f = new FormData(); f.set('room', 'Kitchen'); f.set('state', 'good'); f.append('photos', new File([JPEG], 'a.jpg')); await d.post(`${at}/rooms`, f); await d.post(`${at}/agree`, { seq: 2 });
  assert.match((await d.get(at)).text, /Waiting for the renter to join/); assert.match((await d.get('/account/export')).text, /"room":"Kitchen"/); const { key } = s.db.get('SELECT key FROM files');
  assert.equal((await d.post('/account/delete', { password: 'long enough 1' })).status, 303); for (const t of ['checks', 'check_entries', 'check_photos', 'check_answers', 'files']) assert.equal(s.db.get(`SELECT count(*) n FROM ${t}`).n, 0, t); assert.ok(!(await s.files.get(key)));
});

test('every open province says what it expects', () => {
  for (const [p, r] of Object.entries(RULES).filter(([, x]) => x.open)) { assert.ok(r.check.text.length > 40, p); const c = checkRules(p); assert.ok((c.form ?? c.office)[1].startsWith('https://'), p); }
  assert.deepEqual(Object.keys(RULES).filter((p) => RULES[p].check?.needed), ['AB', 'BC', 'PE']); assert.ok(checkRules('QC').text);
});

test('a home without a province is asked for it before any rule is shown', async () => {
  const s = await started(); s.db.run('DELETE FROM home_places'); const page = (await s.d.get(s.at)).text; assert.match(page, /Choose your province/); assert.doesNotMatch(page, /In Ontario/);
});
