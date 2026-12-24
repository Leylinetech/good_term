import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanJpeg } from '../src/jpeg.js';
import { runJobs } from '../src/jobs.js';
import { PLACE, URL_, market } from './people.js';

const seg = (m, body) => { const b = Buffer.from(body, 'latin1'), h = Buffer.from([0xff, m, 0, 0]); h.writeUInt16BE(b.length + 2, 2); return Buffer.concat([h, b]); };
const END = Buffer.from([0xff, 0xd9]), JPEG = Buffer.concat([Buffer.from([0xff, 0xd8]), seg(0xe0, 'JFIF'), seg(0xe1, 'Exif GPS-SECRET'), seg(0xfe, 'NOTE-SECRET'), seg(0xdb, 'table'), seg(0xda, 'scan'), Buffer.from([1, 2, 0xff, 0, 3, 0xff, 0xd0, 4]), seg(0xda, 'scan2'), Buffer.from([5, 6]), END, Buffer.from('TRAILING-SECRET')]);


test('from listing to a shared home', async () => {
  const s = await market(), eve = await s.join('Eve');
  let page = (await s.may.get('/listings')).text; assert.match(page, /\$2,300/); assert.ok(!page.includes('<b>flat')); assert.ok(!page.includes('Hidden Lane'));
  assert.ok(!(await s.may.get(s.place)).text.includes('Hidden Lane'));
  const at = await s.ask(s.may), other = await s.ask(eve); assert.match((await s.dan.get('/homes')).text, /My homes, 2 waiting on you/);
  page = (await s.dan.get(at)).text; assert.match(page, /Your turn/); assert.match(page, /Hello there/); assert.ok(!(await s.may.get(at)).text.includes('Hidden Lane'));
  assert.equal((await s.step(s.may, at, 'accept', { slot: 0 })).status, 400, 'only the landlord accepts');
  await s.step(s.dan, at, 'accept', { slot: 1 }); page = (await s.may.get(at)).text; assert.match(page, /Hidden Lane/); assert.match(page, /Viewing booked/);
  assert.ok(!(await eve.get(s.place)).text.includes('Hidden Lane'), 'only for the person with the viewing');
  await s.step(s.dan, at, 'rent', { rent: '2250', rent_day: '1', lease_end: '2028-01-31', note: 'Glad you liked it' }); assert.ok(!(await s.dan.get('/listings')).text.includes('Sunny'));
  page = (await s.may.get(at)).text; assert.match(page, /\$2,250/); assert.match(page, /Glad you liked it/);
  await s.step(s.may, at, 'agree'); await s.step(s.dan, at, 'confirm'); const home = (await s.step(s.may, at, 'confirm')).to; assert.match(home, /^\/h\/\d+$/);
  assert.match((await s.may.get(home)).text, /renting from Dan/); assert.match((await s.dan.get(`${home}/lease`)).text, /\$2,250[^]*January 31, 2028/);
  assert.match((await eve.get(other)).text, /no longer available/); assert.ok(s.sent.some((x) => x.to === 'may@example.test' && /offered a place/.test(x.subject)));
  assert.equal((await s.step(s.dan, at, 'rent', { rent: '1', rent_day: '1' })).status, 400);
});
test('suggesting other times goes back and forth, and an offer can be taken back', async () => {
  const s = await market(), eve = await s.join('Eve'), at = await s.ask(s.may), two = await s.ask(eve);
  await s.step(s.dan, at, 'offer', s.times(4)); await s.step(s.may, at, 'others', s.times(5)); await s.step(s.dan, at, 'offer', s.times(6)); await s.step(s.may, at, 'pick', { slot: 0 });
  await s.step(s.dan, two, 'accept', { slot: 0 }); await s.step(s.dan, at, 'rent', { rent: '2300', rent_day: '1' });
  assert.match((await s.step(s.dan, two, 'rent', { rent: '2300', rent_day: '1' })).text, /already offered/);
  await s.step(s.dan, at, 'retract'); assert.equal((await s.step(s.may, at, 'agree')).status, 400); assert.match((await s.may.get('/listings')).text, /Sunny/);
  await s.step(s.dan, two, 'rent', { rent: '2300', rent_day: '1' }); await s.step(eve, two, 'withdraw'); assert.match((await s.may.get('/listings')).text, /Sunny/);
  assert.equal((await s.dan.post(`${at}/decline`, { seq: 1 })).status, 400, 'an old page changes nothing');
  await s.step(s.dan, at, 'decline', { note: 'Good luck' }); assert.match((await s.may.get(at)).text, /Good luck/); assert.equal((await s.may.post(`${at}/messages`, { body: 'hi' })).status, 400);
  assert.equal(s.db.get('SELECT count(*) n FROM homes').n, 0);
});
test('conversations are private, and asking has limits', async () => {
  const s = await market(), eve = await s.join('Eve'), at = await s.ask(s.may), out = s.person();
  assert.equal((await out.get('/listings')).status, 303); assert.equal((await out.get(s.place)).to, `/login?next=${encodeURIComponent(s.place)}`);
  for (const p of ['', '/version']) assert.equal((await eve.get(at + p)).status, 404); assert.equal((await eve.post(`${at}/messages`, { body: 'x' })).status, 400); assert.equal((await eve.post(`${at}/accept`, { seq: 1, slot: 0 })).status, 400);
  for (const p of ['/edit', '/close', '/renew', '/photos']) assert.ok([400, 404].includes((await eve.post(s.place + p, PLACE)).status), p); assert.equal((await eve.get(`${s.place}/edit`)).status, 404);
  assert.match((await s.may.post(`${s.place}/ask`, { message: 'Again', ...s.times(2) })).text, /already asked/); assert.match((await s.dan.post(`${s.place}/ask`, { message: 'Me', ...s.times(2) })).text, /your own/);
  assert.equal((await s.may.post(`${s.place}/ask`, { message: 'x' }, { origin: 'https://evil.test' })).status, 403); assert.equal((await s.may.get('/listings/abc')).status, 404);
});
test('photos lose their hidden details, and only real photos are kept', async () => {
  const s = await market(), send = (p, ...bodies) => { const f = new FormData(); for (const b of bodies) f.append('photos', new File([b], 'a.jpg')); return p.post(`${s.place}/photos`, f); };
  const clean = cleanJpeg(JPEG).toString('latin1'); assert.ok(!/SECRET/.test(clean)); assert.ok(clean.includes('table') && clean.includes('scan2') && clean.endsWith('\xff\xd9')); assert.ok(cleanJpeg(cleanJpeg(JPEG)));
  for (const bad of [Buffer.from('<script>'), JPEG.subarray(0, 40), Buffer.alloc(0)]) assert.equal(cleanJpeg(bad), null);
  assert.equal((await send(s.dan, 'nope')).status, 400); assert.equal((await send(s.dan, JPEG, JPEG)).status, 303); assert.equal((await send(s.dan, ...Array(7).fill(JPEG))).status, 400);
  const r = await s.may.get('/listings/photos/1'); assert.equal(r.headers.get('content-type'), 'image/jpeg'); assert.ok(!/SECRET/.test(r.text)); assert.equal((await s.person().get('/listings/photos/1')).status, 303);
  await s.dan.post(`${s.place}/photos/1/delete`); assert.equal((await s.may.get('/listings/photos/1')).status, 404);
  await s.dan.post(`${s.place}/close`); assert.equal((await s.may.get('/listings/photos/2')).status, 404);
});
test('track records are shown only by choice', async () => {
  const s = await market(), eve = await s.join('Eve'), at = await s.ask(s.may, { share_record: '1' }), quiet = await s.ask(eve);
  assert.match((await s.dan.get(at)).text, /included a track record/); assert.ok(!/track record/.test((await s.dan.get(quiet)).text), 'leaving it out is not pointed out');
  assert.ok(!/track record/.test((await s.may.get(s.place)).text)); await s.dan.post(`${s.place}/edit`, { ...PLACE, show_record: '1' });
  await s.step(s.dan, at, 'accept', { slot: 0 }); s.days(5); assert.match((await s.may.get(s.place)).text, /Answered 1 of 2 enquiries on time/);
  await s.step(s.dan, quiet, 'decline'); assert.match((await s.may.get(s.place)).text, /Answered 1 of 2/, 'a late answer stays late');
  await s.step(s.may, at, 'withdraw'); assert.ok(!/track record/.test((await s.dan.get(at)).text), 'sharing ends with the conversation');
});
test('searching, and listings that go quiet', async () => {
  const s = await market(), has = async (q) => (await s.may.get(`/listings?${q}`)).text.includes('Sunny');
  assert.ok(await has('area=West+End&max=2300&beds=1')); for (const q of ['area=Midtown', 'max=2299', 'beds=2', 'page=2']) assert.ok(!(await has(q)), q); assert.ok(!(await has("area=%27+OR+1"))); assert.ok(await has("max=abc&beds=x&page=-4&province=x")); for (const q of ['area=toronto', 'area=christie', 'province=ON']) assert.ok(await has(q), q); assert.ok(!(await has('province=NS')));
  s.days(46); await s.may.post('/login', { email: 'may@example.test', password: 'long enough 1' }); await s.dan.post('/login', { email: 'dan@example.test', password: 'long enough 1' });
  assert.ok(!(await has(''))); assert.equal((await s.may.get(s.place)).status, 404); await s.dan.post(`${s.place}/renew`); assert.ok(await has(''));
  for (let i = 0; i < 4; i++) assert.equal((await s.dan.post('/listings/new', PLACE)).status, 303); assert.match((await s.dan.post('/listings/new', PLACE)).text, /up to 5/);
  for (const bad of [{ title: '' }, { address: '' }, { area: '' }, { province: '' }, { province: 'QC' }, { bedrooms: '' }, { rent: 'lots' }, { available: 'soon' }]) assert.equal((await s.may.post('/listings/new', { ...PLACE, ...bad })).status, 400);
});
test('three reports hide a listing until the moderator decides', async () => {
  const s = await market({ moderator: 'mod@example.test' }), mod = await s.join('Mod'), at = await s.ask(s.may), who = [s.may, await s.join('Eve'), await s.join('Ann')], seen = async () => (await mod.get('/listings')).text.includes('Sunny');
  for (const p of who.slice(0, 2)) await p.post(`${s.place}/report`, { reason: 'It looks like a scam' }); await who[0].post(`${s.place}/report`, { reason: 'It looks like a scam' }); assert.ok(await seen(), 'one person counts once');
  await who[2].post(`${s.place}/report`, { reason: 'Something else', note: 'Odd' }); assert.ok(!(await seen())); assert.equal(s.sent.filter((x) => x.to === 'mod@example.test').length, 3);
  for (const p of who) assert.equal((await p.get('/reports')).status, 404); assert.equal((await s.dan.post(`/reports/1/keep`)).status, 404); assert.match((await mod.get('/reports')).text, /Odd/);
  await mod.post('/reports/1/keep'); assert.ok(await seen()); await mod.post('/reports/1/remove'); assert.ok(!(await seen())); assert.match((await s.may.get(at)).text, /removed it after a report/); assert.equal((await s.dan.post(`${s.place}/renew`)).status, 400);
});
test('reminders for enquiries go to whoever is holding things up, once', async () => {
  const s = await market(), at = await s.ask(s.may), run = () => runJobs({ core: s.core, mailer: s.mailer, appUrl: URL_ }); s.sent.length = 0;
  await run(); assert.equal(s.sent.length, 0); s.days(3); await run(); await run(); assert.deepEqual(s.sent.map((x) => x.to), ['dan@example.test']); s.sent.length = 0;
  await s.step(s.dan, at, 'offer', s.times(4)); s.sent.length = 0; s.days(2); await run(); assert.deepEqual(s.sent.map((x) => x.to), ['may@example.test']);
});
test('leaving removes listings, photos and enquiries', async () => {
  const s = await market(), f = new FormData(); f.set('photos', new File([JPEG], 'a.jpg')); await s.dan.post(`${s.place}/photos`, f); const at = await s.ask(s.may), key = s.db.get('SELECT key FROM listing_photos').key; assert.ok(await s.files.get(key));
  assert.match((await s.may.get('/account/export')).text, /Hello there/); await s.dan.post('/account/delete', { password: 'long enough 1' });
  assert.equal((await s.may.get(at)).status, 404); assert.equal((await s.may.get('/homes')).status, 200); assert.equal(await s.files.get(key), null); for (const t of ['listings', 'enquiries', 'enquiry_messages', 'listing_photos']) assert.equal(s.db.get(`SELECT count(*) n FROM ${t}`).n, 0, t);
});
test('sample listings are marked, work like real ones, and can all be removed', async () => {
  const s = await market({ moderator: 'dan@example.test' }); assert.equal((await s.may.post('/samples/add')).status, 404); assert.equal((await s.may.post('/samples/remove')).status, 404);
  assert.equal((await s.dan.post('/samples/add')).status, 303); assert.equal((await s.dan.post('/samples/add')).status, 400); assert.equal((await s.dan.post('/listings/new', PLACE)).status, 303, 'samples do not use up the limit');
  const page = (await s.may.get('/listings?area=Scarborough')).text; assert.match(page, /Sample, not a real place/); const at = page.match(/\/listings\/\d+/)[0]; assert.match((await s.may.get(at)).text, /made-up sample/);
  assert.match((await s.may.get(page.match(/\/listings\/photos\/\d+/)[0])).to, /^\/assets\/samples\/living\d\.jpg/); assert.equal((await s.may.post(`${at}/ask`, { message: 'Hello', ...s.times(2) })).status, 303);
  await s.dan.post('/samples/remove'); assert.equal((await s.may.get(at)).status, 404); assert.match((await s.may.get('/listings')).text, /Sunny/); assert.equal(s.db.get('SELECT count(*) n FROM enquiries').n, 0); assert.equal(s.db.get('SELECT count(*) n FROM listings').n, 2);
});
test('the shared home opens for both once each has confirmed', async () => {
  const s = await market(), eve = await s.join('Eve'), at = await s.ask(s.may), other = await s.ask(eve), homes = () => s.db.get('SELECT count(*) n FROM homes').n, seq = () => s.db.get('SELECT seq FROM enquiries WHERE id=1').seq;
  await s.step(s.dan, at, 'accept', { slot: 0 }); await s.step(s.dan, at, 'rent', { rent: '2300', rent_day: '1' });
  for (const p of [s.may, s.dan]) assert.equal((await s.step(p, at, 'confirm')).status, 400, 'not before the offer is accepted');
  assert.equal((await s.step(s.dan, at, 'agree')).status, 400, 'only the renter accepts'); await s.step(s.may, at, 'agree'); assert.equal((await s.step(s.may, at, 'agree')).status, 400);
  for (const p of [s.may, s.dan]) { const x = (await p.get(at)).text; assert.match(x, /Your turn/); assert.match(x, /it&#39;s rented|it's rented/); assert.match((await p.get('/homes')).text, /My homes, \d waiting on you/); }
  const old = seq(); await s.step(s.may, at, 'confirm'); assert.equal(homes(), 0); assert.equal((await s.step(s.may, at, 'confirm')).status, 400, 'one person counts once'); assert.equal(homes(), 0);
  assert.ok(!/Your turn/.test((await s.may.get(at)).text)); assert.match((await s.dan.get(at)).text, /May confirmed/); assert.equal((await eve.post(`${at}/confirm`, { seq: old })).status, 400); assert.ok(!/no longer available/.test((await eve.get(other)).text));
  const home = (await s.dan.post(`${at}/confirm`, { seq: old })).to; assert.match(home, /^\/h\/\d+$/); assert.equal(homes(), 1);
  assert.equal((await s.may.get(at)).to, home, 'the one who was waiting is taken there too'); assert.equal((await s.may.get(at)).status, 200, 'the conversation stays readable afterwards');
  for (const p of [s.may, s.dan]) assert.match((await p.get(home)).text, /Moving in\? Check the home together/); for (const p of [s.may, s.dan]) assert.doesNotMatch((await p.get('/homes')).text, /waiting on you/, 'nothing is left over once the deal is done'); assert.equal((await s.may.post(`${at}/confirm`, { seq: old })).to, home); assert.equal(homes(), 1); assert.match((await eve.get(other)).text, /no longer available/);
});
test('either person can step back before both have confirmed, and both are reminded', async () => {
  const s = await market(), at = await s.ask(s.may), offer = async () => { await s.step(s.dan, at, 'rent', { rent: '2300', rent_day: '1' }); await s.step(s.may, at, 'agree'); }, run = () => runJobs({ core: s.core, mailer: s.mailer, appUrl: URL_ });
  await s.step(s.dan, at, 'accept', { slot: 0 }); await offer(); await s.step(s.may, at, 'confirm'); await s.step(s.dan, at, 'retract'); await offer(); { const x = (await s.dan.get(at)).text; assert.match(x, /Yes, it&#39;s rented|Yes, it's rented/, 'a new offer starts over'); assert.doesNotMatch(x, /confirmed it&#39;s rented\. Confirm too|You&#39;ve confirmed\. Once/); };
  s.sent.length = 0; s.days(7); await run(); await run(); assert.deepEqual(s.sent.map((x) => x.to).sort(), ['dan@example.test', 'may@example.test']);
  await s.step(s.dan, at, 'confirm'); await s.step(s.may, at, 'withdraw'); assert.equal((await s.step(s.may, at, 'confirm')).status, 400); assert.equal(s.db.get('SELECT count(*) n FROM homes').n, 0); assert.match((await s.may.get('/listings')).text, /Sunny/);
});
test('a landlord can end things after making an offer', async () => {
  const s = await market(), at = await s.ask(s.may); await s.step(s.dan, at, 'accept', { slot: 0 }); await s.step(s.dan, at, 'rent', { rent: '2300', rent_day: '1' }); await s.step(s.may, at, 'agree');
  assert.equal((await s.step(s.dan, at, 'decline')).status, 303); assert.match((await s.may.get(at)).text, /won&#39;t work out|won't work out/); assert.equal((await s.step(s.may, at, 'confirm')).status, 400); assert.match((await s.may.get('/listings')).text, /Sunny/);
});
test('whoever lists a place confirms their right to rent it out, and renters see it', async () => {
  const s = await market(), { basis, ...without } = PLACE; assert.equal(basis, 'own'); assert.match((await s.may.get(s.place)).text, /Dan says they own this place\. Good Terms hasn.*t checked/);
  for (const bad of [without, { ...PLACE, basis: 'maybe' }, { ...PLACE, basis: 'constructor' }]) assert.match((await s.dan.post('/listings/new', bad)).text, /confirm that you own/); assert.equal(s.db.get('SELECT count(*) n FROM listings').n, 1, 'nothing is half saved');
  assert.equal((await s.dan.post(`${s.place}/edit`, without)).status, 400); assert.equal((await s.dan.post(`${s.place}/edit`, { ...PLACE, basis: 'allowed' })).status, 303); assert.match((await s.may.get(s.place)).text, /the owner agreed that they can rent it out/);
  s.db.run('DELETE FROM listing_rights'); assert.match((await s.dan.get(s.place)).text, /Confirm that you own this place/); assert.ok(!/own this place/.test((await s.may.get(s.place)).text), 'renters are not shown a claim nobody made');
  await s.dan.post(`${s.place}/edit`, PLACE); await s.dan.post('/account/delete', { password: 'long enough 1' }); assert.equal(s.db.get('SELECT count(*) n FROM listing_rights').n, 0);
});
