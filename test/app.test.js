import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays } from '../src/dates.js';
import { URL_, setup } from './people.js';
import { runJobs } from '../src/jobs.js';
import { createMailer } from '../src/mail.js';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

test('two people sign up, join, and finish a repair together', async () => {
  const s = setup(), { d, m, home } = await s.pair(), day = addDays(s.core.today(), 2);
  await m.post(`${home}/items`, { title: 'Tap <b>drips</b>', room: 'Kitchen' });
  let page = (await d.get(home)).text; assert.match(page, /1 for you/); assert.ok(!page.includes('<b>drips'), 'text is escaped');
  assert.equal((await d.post(`${home}/items/1/offer`, { seq: '1', date0: day, start0: '09:00', end0: '11:00', start1: '09:00', end1: '11:00' })).status, 303);
  assert.equal((await m.post(`${home}/items/1/pick`, { seq: '2', slot: '0' })).status, 303);
  assert.equal((await m.post(`${home}/items/1/pick`, { seq: '2', slot: '0' })).status, 400, 'a second tap changes nothing');
  s.days(2); await d.post(`${home}/items/1/done`, { seq: '3' }); await m.post(`${home}/items/1/confirm`, { seq: '4' }); await m.post(`${home}/items/1/praise`, { word: 'Clear' });
  page = (await d.get(`${home}/record`)).text; assert.match(page, /3 of 3/); assert.match(page, /Clear 1/);
  assert.ok(s.sent.some((x) => x.to === 'daniel@example.test' && /repair request/.test(x.subject))); assert.ok(s.sent.some((x) => x.to === 'maya@example.test' && /Your turn/.test(x.subject)));
});
test('every page of a home opens for both people, joined or not, open or closed', async () => {
  const s = setup(), solo = s.person(); await solo.post('/signup', { name: 'Sam', email: 'sam@example.test', password: 'long enough 3' });
  const own = (await solo.post('/homes/new', { role: 'renter', label: 'Flat', rent: '1500', rent_day: '31', lease_end: '' })).to; await solo.post(`${own}/items`, { title: 'Fan', room: 'Bathroom' });
  const { d, m, home } = await s.pair(); s.days(25);
  await d.post(`${home}/changes`, { close: '1' });
  for (const round of ['open', 'closed']) {
    for (const [p, h] of [[solo, own], [d, home], [m, home]]) for (const t of ['', '/messages', '/lease', '/record']) { const r = await p.get(h + t); assert.equal(r.status, 200, `${round} ${h}${t}`); assert.ok(!/undefined|\[object|NaN/.test(r.text), `${round} ${h}${t}`); }
    if (round === 'open') { const at = (await m.get(home)).text.match(/\/h\/\d+\/changes\/\d+\/yes/)[0]; await m.post(at); assert.match((await d.get(home)).text, /closed/i); }
  }
  for (const p of ['/homes', '/homes/new', '/account']) assert.equal((await d.get(p)).status, 200);
});
test('a new person is asked what they want to do, and everything of theirs is on one page', async () => {
  const s = setup(), p = s.person(); await p.post('/signup', { name: 'Sam', email: 'sam@example.test', password: 'long enough 3' });
  const first = (await p.get('/homes')).text; for (const x of ['Find a place to rent', 'Rent out a place', 'Add a home you already rent']) assert.ok(first.includes(x), x);
  for (const [old, to] of [['/listings/yours', '/homes'], ['/profile', '/account']]) { const r = await p.get(old); assert.equal(r.status, 303); assert.equal(r.to, to); }
  const { d, m, home } = await s.pair(); assert.ok(!(await m.get('/homes')).text.includes('What would you like to do?'));
  await m.post(`${home}/items`, { title: 'Fan', room: 'Bathroom' }); assert.match((await d.get('/homes')).text, /My homes, 1 waiting on you[^]*1 for you/); assert.ok(!/<\/h1>0/.test((await d.get('/homes')).text));
});
test('the lease question waits until it is useful, but is always there to open', async () => {
  const s = setup(), { d, home } = await s.pair(), id = s.db.get('SELECT id FROM homes').id, set = (day) => s.db.run('UPDATE homes SET lease_end=? WHERE id=?', day, id), page = async () => (await d.get(`${home}/lease`)).text;
  set(s.core.dayAt(id).replace(/^\d+/, (y) => Number(y) + 1)); assert.match(await page(), /<summary>What happens after/); assert.doesNotMatch(await page(), /Move-out check<\/b>/);
  set(s.core.dayAt(id)); assert.match(await page(), /<h2>What happens after/); assert.match(await page(), /Move-out check<\/b>/);
});
test('the Home tab points to things waiting in the Lease tab', async () => {
  const s = setup(), { d, m, home } = await s.pair(); assert.match((await d.get(home)).text, /All clear/);
  await m.post(`${home}/lease`, { answer: 'year' }); assert.match((await d.get(home)).text, /1 thing for you in the Lease tab/); assert.ok(!/Stay for another year/.test((await d.get(`${home}/lease`)).text));
});
test('a private test needs the sign-up code or a working invitation', async () => {
  const s = setup({ signupCode: 'maple-1234' }), d = s.person(), who = (n) => ({ name: n, email: `${n}@example.test`, password: 'long enough 1' });
  assert.match((await d.get('/signup')).text, /Sign-up code/);
  for (const extra of [{}, { code: 'nope' }, { next: '/invite/made-up' }, { next: '/homes' }]) assert.equal((await d.post('/signup', { ...who('dan'), ...extra })).status, 400);
  assert.equal((await d.post('/signup', { ...who('dan'), code: ' maple-1234 ' })).status, 303);
  const home = (await d.post('/homes/new', { role: 'landlord', label: 'Condo', rent: '2350', rent_day: '1', lease_end: '' })).to, next = (await d.get(home)).text.match(/\/invite\/[\w-]+/)[0], m = s.person();
  assert.ok(!/Sign-up code/.test((await m.get(`/signup?next=${next}`)).text)); assert.equal((await m.post('/signup', { ...who('may'), next })).to, next);
  assert.equal((await m.post(next)).to, home); assert.equal((await s.person().post('/signup', { ...who('eve'), next })).status, 400, 'a used invitation is not a way in');
});
test('strangers see nothing', async () => {
  const s = setup(), { m, home } = await s.pair(), f = new FormData(); f.set('file', new File([PNG], 'lease.png')); await m.post(`${home}/files`, f);
  const eve = s.person(); assert.equal((await eve.get(home)).to, `/login?next=${encodeURIComponent(home)}`);
  await eve.post('/signup', { name: 'Eve', email: 'eve@example.test', password: 'long enough 4' });
  for (const p of ['', '/messages', '/lease', '/record', '/files/1', '/version']) assert.equal((await eve.get(home + p)).status, 404, p);
  for (const p of ['/messages', '/items', '/changes', '/files', '/rent/2027-02', '/invite']) assert.equal((await eve.post(home + p, { body: 'x' })).status, 404, p);
});
test('forms from other sites are refused', async () => {
  const s = setup(), { m, home } = await s.pair();
  for (const origin of ['https://evil.test', 'null', '']) assert.equal((await m.post(`${home}/messages`, { body: 'hi' }, { origin })).status, 403);
  assert.equal(s.db.get('SELECT count(*) n FROM messages').n, 0);
  for (const next of ['https://evil.test', '//evil.test', '/\\evil.test']) assert.equal((await s.person().post('/login', { email: 'maya@example.test', password: 'long enough 2', next })).to, '/homes');
});
test('sign-in is limited, resets work once, and old sessions end', async () => {
  const s = setup(), { m, home } = await s.pair(), x = s.person();
  await x.post('/forgot', { email: 'maya@example.test' }); const path = s.sent.at(-1).body.match(/\/reset\/[\w-]+/)[0];
  assert.equal((await x.post(path, { password: 'short' })).status, 400); assert.equal((await x.post(path, { password: 'brand new pass' })).status, 303);
  assert.equal((await x.get(home)).status, 200); assert.equal((await m.get(home)).status, 303); assert.equal((await s.person().post(path, { password: 'another pass 1' })).status, 400);
  const n = s.sent.length; await x.post('/forgot', { email: 'nobody@example.test' }); assert.equal(s.sent.length, n);
  let last; for (let i = 0; i < 11; i++) last = await s.person().post('/login', { email: 'daniel@example.test', password: 'wrong wrong' }); assert.match(last.text, /Too many tries/);
});
test('uploads are checked by content and served safely', async () => {
  const s = setup(), { m, d, home } = await s.pair(), send = (body, name, extra = {}) => { const f = new FormData(); f.set('file', new File([body], name, { type: 'image/png' })); for (const k in extra) f.set(k, extra[k]); return m.post(`${home}/files`, f); };
  assert.equal((await send('<script>alert(1)</script>', 'x.png')).status, 400); assert.equal((await send(PNG, '../../"evil".png')).status, 303);
  const r = await d.get(`${home}/files/1`); assert.equal(r.headers.get('content-type'), 'image/png'); assert.match(r.headers.get('content-security-policy'), /sandbox/); assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  const big = Buffer.concat([PNG, Buffer.alloc(10.5 * 1024 * 1024)]); assert.ok([400, 413].includes((await send(big, 'big.png')).status)); assert.equal(s.db.get('SELECT count(*) n FROM files').n, 1);
  const large = Buffer.concat([PNG, Buffer.alloc(3 * 1024 * 1024, 7)]); await s.files.put('large', large); assert.ok(large.equals(await s.files.get('large')), 'large files come back unchanged'); await s.files.del(['large']); assert.equal(await s.files.get('large'), null);
  const f = new FormData(); f.set('title', 'Mould'); f.set('room', 'Bathroom'); f.set('file', new File([PNG], 'a.png')); await m.post(`${home}/items`, f); assert.match((await d.get(home)).text, /files\/2/);
});
test('a share link hides private details and can be stopped', async () => {
  const s = setup(), { d, m, home } = await s.pair(); await m.post(`${home}/items`, { title: 'Secret leak', room: 'Kitchen' }); s.days(5);
  await d.post('/share/landlord', { home: home.split('/').pop(), show: 'reply' }); const link = (await d.get(`${home}/record`)).text.match(/\/s\/[\w-]+/)[0];
  const r = await s.person().get(link); assert.equal(r.status, 200); assert.match(r.text, /0 of 1/); assert.match(r.text, /Left out by Daniel/); assert.ok(!/Secret|Maya|Condo/.test(r.text)); assert.equal(r.headers.get('x-robots-tag'), 'noindex');
  await m.post('/share/1/stop'); assert.equal((await s.person().get(link)).status, 200); await d.post('/share/1/stop'); assert.equal((await s.person().get(link)).status, 404);
});
test('reminders go out once, to the right person, and not at night', async () => {
  const s = setup(), { m, home } = await s.pair(); await m.post(`${home}/items`, { title: 'Tap', room: 'Kitchen' }); s.sent.length = 0;
  const run = () => runJobs({ core: s.core, mailer: s.mailer, appUrl: URL_ }); await run(); assert.equal(s.sent.length, 0);
  s.days(3); await run(); await run(); assert.deepEqual(s.sent.map((x) => [x.to, x.subject]), [['daniel@example.test', 'Due today: Tap']]);
  s.days(1.5); await run(); assert.equal(s.sent.length, 1, 'quiet at night'); s.days(0.5); await run(); assert.equal(s.sent.at(-1).subject, 'Still open: Tap');
});
test('deleting an account removes the person and keeps shared history', async () => {
  const s = setup(), { d, m, home } = await s.pair(); await m.post(`${home}/messages`, { body: 'Hello' }); assert.match((await m.get('/account/export')).text, /Hello/);
  assert.equal((await m.post('/account/delete', { password: 'nope nope nope' })).status, 400); await m.post('/account/delete', { password: 'long enough 2' });
  assert.equal((await m.get('/homes')).status, 303); assert.equal(s.db.get('SELECT count(*) n FROM users WHERE email LIKE ?', 'maya%').n, 0);
  const page = (await d.get(`${home}/messages`)).text; assert.match(page, /Hello/); assert.match(page, /Former member/); assert.ok(!page.includes('Maya')); await d.post('/account/delete', { password: 'long enough 1' });
});
test('email goes to the provider, and a failure never breaks the app', async () => {
  const real = globalThis.fetch, calls = [], quiet = { info() {}, error() {} };
  try {
    globalThis.fetch = async (u, o) => { calls.push([u, JSON.parse(o.body)]); return new Response('{}'); }; const mail = createMailer({ key: 'k', from: 'a@b.test', log: quiet });
    assert.equal(await mail.send('c@d.test', 'Hi', 'Body'), true); assert.deepEqual(calls[0][1].to, ['c@d.test']); globalThis.fetch = async () => { throw new Error('down'); }; assert.equal(await mail.send('c@d.test', 'Hi', 'Body'), false);
  } finally { globalThis.fetch = real; }
});
test('the front page explains the app, and mentions the code only while one is needed', async () => {
  const s = setup(), open = await s.person().get('/'), shut = await setup({ signupCode: 'maple-1234' }).person().get('/');
  for (const r of [open, shut]) { assert.equal(r.status, 200); assert.match(r.text, /<h1>Rent on good terms<\/h1>/); assert.match(r.text, /name="description"/); for (const to of ['/signup', '/login', '#how']) assert.ok(r.text.includes(`href="${to}"`), to); assert.ok(r.text.includes('id="how"')); assert.ok(!/ style="/.test(r.text)); }
  assert.ok(!open.text.includes('sign-up code')); assert.match(shut.text, /sign-up code/);
  for (const name of ['Alberta', 'Ontario', 'Saskatchewan']) assert.ok(open.text.includes(`<li>${name}</li>`)); assert.ok(!open.text.includes('<li>Quebec</li>'));
  const { d } = await s.pair(); assert.equal((await d.get('/')).to, '/homes');
});
