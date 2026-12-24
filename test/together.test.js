import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays } from '../src/dates.js';
import { runJobs } from '../src/jobs.js';
import { RULES, leaving, together } from '../src/rules.js';
import { URL_, setup } from './people.js';

const link = (t) => t.match(/\/invite\/[\w-]+/)?.[0], bad = /undefined|\[object|NaN/;
/** Daniel rents to Maya. Lee joins the lease, and Sam moves in without being on it. */
async function house({ lee = true, sam = true } = {}) {
  const s = setup(), { d, m, home } = await s.pair(), id = Number(home.split('/').pop()), idOf = (n) => s.db.get('SELECT id FROM users WHERE name=?', n).id;
  const join = async (name, on) => {
    await m.post(`${home}/changes`, { add: '1', name, on_lease: on });
    for (const p of [d, ...(everyone.l ? [everyone.l] : [])]) { const yes = (await p.get(home)).text.match(/\/h\/\d+\/changes\/\d+\/yes/)?.[0]; if (yes) await p.post(yes); }
    const at = link((await m.get(home)).text), p = s.person(); assert.ok(at, `a link for ${name}`);
    await p.post('/signup', { name, email: `${name.toLowerCase()}@example.test`, password: 'long enough 3', next: at }); assert.equal((await p.post(at)).to, home); if (on === 'yes') everyone.l = p; return p;
  };
  const everyone = {}; if (lee) await join('Lee', 'yes'); if (sam) everyone.r = await join('Sam', 'no');
  const area = (n, role, key) => { const a = s.core.record(idOf(n), role, id).areas.find((x) => x.key === key); return [a.kept, a.total]; };
  const act = (p, item, a, f = {}) => p.post(`${home}/items/${item}/${a}`, { seq: s.db.get('SELECT seq FROM items WHERE id=?', item).seq, ...f });
  const times = { date0: addDays(s.core.today(), 2), start0: '09:00', end0: '11:00' };
  return { ...s, d, m, ...everyone, home, id, idOf, join, area, act, times };
}

test('a co-renter joins only once everyone on the lease has agreed', async () => {
  const s = await house({ lee: false, sam: false }), { d, m, home } = s;
  await m.post(`${home}/messages`, { body: 'Just between us two' });
  await m.post(`${home}/changes`, { add: '1', name: 'Lee', on_lease: 'yes' });
  assert.ok(!link((await m.get(home)).text), 'no link before the landlord agrees'); assert.match((await m.get(home)).text, /Waiting for Daniel to agree/);
  const page = (await d.get(home)).text; assert.match(page, /Maya suggested adding Lee/); await d.post(page.match(/\/h\/\d+\/changes\/\d+\/yes/)[0]);
  assert.ok(!link((await d.get(home)).text), 'only the person who suggested it has the link'); assert.ok(s.sent.some((x) => x.to === 'maya@example.test' && /send the link/.test(x.subject)));
  const at = link((await m.get(home)).text), l = s.person(), open = (await l.get(at)).text; assert.match(open, /renter on the lease/); assert.match(open, /\$2,350/); assert.ok(!bad.test(open));
  assert.equal((await d.post(at)).status, 400, 'someone already here cannot use it');
  await l.post('/signup', { name: 'Lee', email: 'lee@example.test', password: 'long enough 3', next: at }); await l.post(at);
  assert.equal((await s.person().get(at)).status, 404, 'the link works once');
  const chat = (await l.get(`${home}/messages`)).text; assert.ok(!/between us two/.test(chat)); assert.match(chat, /before you joined/);
  assert.match((await d.get(home)).text, /renting to Maya and Lee/); assert.match((await m.get(home)).text, /renting from Daniel, with Lee/);
});
test('what renters do together counts the same for each of them, from the day they joined', async () => {
  const s = await house({ lee: false, sam: false }), { d, m, home } = s;
  await m.post(`${home}/items`, { title: 'Tap drips', room: 'Kitchen' }); await s.act(d, 1, 'offer', s.times); s.days(3); await m.get(home); // Maya misses her date before Lee arrives
  assert.deepEqual(s.area('Maya', 'renter', 'reply'), [0, 1]);
  const l = await s.join('Lee', 'yes'); await s.act(l, 1, 'others'); assert.deepEqual(s.area('Lee', 'renter', 'reply'), [0, 0], "an earlier miss is not Lee's");
  await s.act(d, 1, 'offer', { ...s.times, date0: addDays(s.core.today(), 2) }); await s.act(l, 1, 'pick', { slot: '0' });
  assert.deepEqual(s.area('Lee', 'renter', 'reply'), [1, 1]); assert.deepEqual(s.area('Maya', 'renter', 'reply'), [1, 2]);
  s.days(2); await s.act(d, 1, 'done'); await s.act(l, 1, 'confirm'); assert.deepEqual(s.area('Maya', 'renter', 'access'), [1, 1]); assert.deepEqual(s.area('Lee', 'renter', 'access'), [1, 1]);
  await d.post(`${home}/items/1/praise`, { word: 'Quick' }); assert.equal(s.core.record(s.idOf('Lee'), 'renter').praise[0].n, 1, 'thanks go to whoever did it'); assert.equal(s.core.record(s.idOf('Maya'), 'renter').praise[0].n, 0);
  assert.deepEqual(s.area('Daniel', 'landlord', 'repair'), [1, 1], 'the landlord is counted once');
  s.days(1); const r = await s.join('Sam', 'no'); assert.ok(!/What went well/.test((await r.get(home)).text)); assert.equal((await r.post(`${home}/items/1/praise`, { word: 'Quick' })).status, 400, 'nobody rates work from before they arrived');
});
test('a missed date is recorded and reminded once for each renter on the lease, and forgiven for all', async () => {
  const s = await house(), { d, m, home } = s;
  await m.post(`${home}/items`, { title: 'Fan', room: 'Bathroom' }); await s.act(d, 1, 'offer', s.times); s.sent.length = 0; s.days(3);
  for (let i = 0; i < 2; i++) await runJobs({ core: s.core, mailer: s.mailer, appUrl: URL_ });
  assert.deepEqual(s.sent.filter((x) => /Still open/.test(x.subject)).map((x) => x.to).sort(), ['lee@example.test', 'maya@example.test']);
  assert.deepEqual([s.area('Maya', 'renter', 'reply'), s.area('Lee', 'renter', 'reply'), s.area('Sam', 'renter', 'reply')], [[0, 1], [0, 1], [0, 0]]);
  const page = (await d.get(`${home}/record`)).text; assert.match(page, /Maya kept 0 of 1/); assert.match(page, /Lee kept 0 of 1/);
  await d.post(page.match(/\/h\/\d+\/record\/\d+\/excuse/)[0]); assert.equal(s.db.get('SELECT count(*) n FROM commitments WHERE excused=1').n, 2);
  assert.equal((await s.l.post(`${home}/record/${s.db.get('SELECT id FROM commitments WHERE user_id=?', s.idOf('Maya')).id}/excuse`)).status, 400, 'a co-renter cannot forgive the other');
});
test('rent is agreed between the two sides, not between renters', async () => {
  const s = await house(), { d, m, l, home } = s; s.days(25);
  await m.post(`${home}/rent/2027-02`, { day: '2027-02-03' }); assert.equal((await l.post(`${home}/rent/2027-02/agree`, { day: '2027-02-03' })).status, 400);
  assert.match((await l.get(`${home}/lease`)).text, /Maya said it was paid/); await d.post(`${home}/rent/2027-02/agree`, { day: '2027-02-03' });
  assert.deepEqual([s.area('Maya', 'renter', 'rent'), s.area('Lee', 'renter', 'rent'), s.area('Sam', 'renter', 'rent')], [[0, 1], [0, 1], [0, 0]]);
});
test('the lease check-in and changes wait for everyone on the lease', async () => {
  const s = await house(), { d, m, l, home } = s;
  await m.post(`${home}/lease`, { answer: 'year' }); await d.post(`${home}/lease`, { answer: 'year' });
  let page = (await d.get(`${home}/lease`)).text; assert.ok(!/Stay for another year/.test(page)); assert.match(page, /Lee hasn&#39;t answered/);
  await l.post(`${home}/lease`, { answer: 'change' }); page = (await d.get(`${home}/lease`)).text; assert.match(page, /Stay for another year/); assert.match(page, /I may move out/);
  await d.post(`${home}/changes`, { province: 'ON', label: 'Condo two', rent: '2300', rent_day: '1', lease_end: '2027-04-30' }); const yes = (await m.get(home)).text.match(/\/h\/\d+\/changes\/\d+\/yes/)[0];
  await m.post(yes); assert.equal(s.core.view(s.id, s.idOf('Maya')).home.label, 'Condo'); assert.match((await m.get(`${home}/lease`)).text, /You agreed\. Waiting for Lee/);
  assert.equal((await s.r.post(yes)).status, 404); await l.post(yes); assert.equal(s.core.view(s.id, s.idOf('Maya')).home.label, 'Condo two');
});
test("a roommate who isn't on the lease can help, but never sees the rent, lease, files or record", async () => {
  const s = await house(), { d, m, r, home } = s;
  await m.post('/profile/renter', { legal: 'Maya Private', phone: '416 555 0100' }); await d.post('/profile/landlord', { legal: 'Daniel Private', phone: '416 555 0199', pay: 'pay@example.test', urgent: 'Call the super' });
  const file = new FormData(); file.set('file', new File([Buffer.from('%PDF-1.4 lease')], 'lease.pdf')); await m.post(`${home}/files`, file); const fileId = s.db.get('SELECT id FROM files').id;
  assert.equal((await m.get(`${home}/files/${fileId}`)).status, 200); assert.equal((await r.get(`${home}/files/${fileId}`)).status, 404);
  const page = (await r.get(home)).text; assert.match(page, /Call the super/); assert.ok(!/2,350|Private|pay@example|555 0199|Lease<\/a>|Record<\/a>|came by without/.test(page)); assert.ok(!bad.test(page));
  for (const p of ['/lease', '/record']) assert.equal((await r.get(home + p)).status, 404, p);
  for (const [p, f] of [['/rent/2027-02', { day: '2027-02-01' }], ['/lease', { answer: 'year' }], ['/changes', { close: '1' }], ['/claims', { day: s.core.today() }], ['/place', { province: 'BC' }], ['/invite', {}]]) assert.equal((await r.post(home + p, f)).status, 404, p);
  assert.throws(() => s.core.propose(s.id, s.idOf('Sam'), { close: '1' }), /on the lease/); assert.equal(s.core.homesOf(s.idOf('Sam'))[0].rent_cents, undefined);
  assert.ok(!/rent_cents/.test((await r.get('/account/export')).text));
  assert.equal((await r.post(`${home}/items`, { title: 'Window sticks', room: 'Bedroom' })).status, 303); await s.act(d, 1, 'offer', s.times); assert.equal((await s.act(r, 1, 'pick', { slot: '0' })).status, 303);
  const seen = (await d.get(home)).text; assert.ok(!/Sam's contact|Sam&#39;s contact/.test(seen)); assert.match(seen, /Roommate, not on the lease/);
});
test("roommates off the lease are the renters' decision, not the landlord's", async () => {
  const s = await house({ sam: false }), { d, m, l, home } = s;
  await m.post(`${home}/changes`, { add: '1', name: 'Noor', on_lease: 'no' });
  for (const p of ['', '/lease']) assert.ok(!/Noor/.test((await d.get(home + p)).text), 'the landlord is not asked');
  const yes = (await l.get(home)).text.match(/\/h\/\d+\/changes\/\d+\/yes/)[0]; assert.equal((await d.post(yes)).status, 400); await l.post(yes); assert.ok(link((await m.get(home)).text)); assert.ok(!/Noor/.test((await d.get(home)).text));
  assert.equal((await d.post(`${home}/changes`, { add: '1', name: 'Kai', on_lease: 'no' })).status, 400);
  const waiting = s.db.get('SELECT id FROM co_invites').id; assert.equal((await d.post(`${home}/coming/${waiting}/drop`)).status, 400); assert.equal((await l.post(`${home}/coming/${waiting}/drop`)).status, 303); assert.equal(s.db.get('SELECT count(*) n FROM co_invites').n, 0);
});
test('a renter can move out while the others carry on', async () => {
  const s = await house(), { d, m, l, r, home } = s; s.days(25);
  await m.post(`${home}/rent/2027-02`, { day: '2027-02-01' }); await d.post(`${home}/rent/2027-02/agree`, { day: '2027-02-01' });
  assert.match((await m.get(home)).text, /not a notice to the landlord/); assert.equal((await m.post(`${home}/leave`)).to, '/homes');
  assert.equal((await m.get(home)).status, 404); assert.equal(s.core.record(s.idOf('Maya'), 'renter').kept, 1, 'the record goes with them');
  assert.equal(s.sent.filter((x) => /left your shared home/.test(x.subject)).length, 3); assert.ok((await m.get('/homes')).text.includes('Add a home you already rent'));
  const page = (await d.get(home)).text; assert.match(page, /renting to Lee and Sam/); assert.ok(!/>Maya</.test(page));
  s.days(28); for (const [p, email, password] of [[l, 'lee@example.test', 'long enough 3'], [r, 'sam@example.test', 'long enough 3'], [d, 'daniel@example.test', 'long enough 1']]) await p.post('/login', { email, password }); // they were signed out by now
  await l.post(`${home}/rent/2027-03`, { day: '2027-03-01' }); await d.post(`${home}/rent/2027-03/agree`, { day: '2027-03-01' }); assert.deepEqual([s.area('Lee', 'renter', 'rent'), s.area('Maya', 'renter', 'rent')], [[2, 2], [1, 1]]);
  assert.equal((await l.post(`${home}/leave`)).status, 400, 'the last person on the lease closes the home instead'); assert.equal((await d.post(`${home}/leave`)).status, 400);
  assert.equal((await d.post(`${home}/people/${s.idOf('Sam')}/remove`)).status, 400); assert.equal((await l.post(`${home}/people/${s.idOf('Daniel')}/remove`)).status, 400);
  await l.post(`${home}/people/${s.idOf('Sam')}/remove`); assert.equal((await r.get(home)).status, 404);
});
test('deleting an account moves that person out, and the home goes on', async () => {
  const s = await house(), { d, m, l, r, home } = s; await m.post(`${home}/changes`, { add: '1', name: 'Noor', on_lease: 'yes' });
  assert.equal((await m.post('/account/delete', { password: 'long enough 2' })).to, '/'); assert.equal((await d.get(home)).status, 200); assert.equal(s.core.view(s.id, s.idOf('Lee')).home.closed, 0); assert.equal(s.core.change(s.id), null);
  assert.equal((await r.post('/account/delete', { password: 'long enough 3' })).to, '/'); await l.post('/account/delete', { password: 'long enough 3' }); assert.equal(s.core.view(s.id, s.idOf('Daniel')).home.closed, 1);
  for (const t of ['', '/messages', '/lease', '/record']) { const p = await d.get(home + t); assert.equal(p.status, 200); assert.ok(!bad.test(p.text), t); }
});
test('renters can start together before the landlord joins', async () => {
  const s = setup(), m = s.person(), l = s.person(), d = s.person(), up = (p, name, next) => p.post('/signup', { name, email: `${name}@example.test`, password: 'long enough 1', next });
  await up(m, 'Maya', ''); const home = (await m.post('/homes/new', { role: 'renter', province: 'BC', label: 'Flat', rent: '1500', rent_day: '1' })).to, forLandlord = link((await m.get(home)).text);
  await m.post(`${home}/changes`, { add: '1', name: 'Lee', on_lease: 'yes' }); const at = [...(await m.get(home)).text.matchAll(/\/invite\/[\w-]+/g)].map((x) => x[0]).find((x) => x !== forLandlord);
  assert.match((await m.get(home)).text, /ends the tenancy for everyone|Add a co-renter/); await up(l, 'Lee', at); assert.equal((await l.post(at)).to, home);
  await l.post(`${home}/leave`); assert.equal((await l.post(forLandlord)).status, 400, 'a former renter cannot come back as the landlord');
  await up(d, 'Dan', forLandlord); assert.equal((await d.post(forLandlord)).to, home); assert.match((await d.get(home)).text, /renting to Maya/);
  for (const p of [m, d]) for (const t of ['', '/messages', '/lease', '/record']) assert.ok(!bad.test((await p.get(home + t)).text));
  const solo = s.person(); await up(solo, 'Solo', ''); const own = (await solo.post('/homes/new', { role: 'renter', province: 'ON', label: 'Room', rent: '900', rent_day: '1' })).to; await solo.post(`${own}/changes`, { add: '1', name: 'Kai', on_lease: 'no' });
  assert.equal((await solo.post('/account/delete', { password: 'long enough 1' })).to, '/', 'an unused invitation does not get in the way');
});
test('a home has a limit, and every page opens for everyone', async () => {
  const s = await house(), { d, m, l, r, home } = s;
  for (const [p, tabs] of [[d, 4], [m, 4], [l, 4], [r, 2]]) for (const t of ['', '/messages', '/lease', '/record'].slice(0, tabs)) { const page = await p.get(home + t); assert.equal(page.status, 200); assert.ok(!bad.test(page.text), t); }
  for (const n of [1, 2, 3]) { await m.post(`${home}/changes`, { add: '1', name: `Guest${n}`, on_lease: 'no' }); await l.post((await l.get(home)).text.match(/\/h\/\d+\/changes\/\d+\/yes/)[0]); }
  assert.equal((await m.post(`${home}/changes`, { add: '1', name: 'Seven', on_lease: 'no' })).status, 400); assert.match((await m.get(home)).text, /up to 6 renters/);
});
test('shared lease wording exists for every province, and is only firm where a source was found', () => {
  for (const [p, r] of Object.entries(RULES)) { assert.ok(together(p).length > 40 && leaving(p).length > 40, p); assert.equal(/can usually ask any one/.test(together(p)), Boolean(r.shared), p); }
  for (const p of ['BC', 'NS', 'NL']) assert.match(leaving(p), /everyone/);
});
