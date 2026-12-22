// A running app with people who can use it, for the tests.
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { addDays } from '../src/dates.js';
import { assets, openDb, openFiles } from './host.js';

export const URL_ = 'https://goodterms.test';
export function setup(options) {
  let t = Date.parse('2027-01-11T15:00:00Z'); const sent = [], db = openDb(), files = openFiles(), mailer = { enabled: true, send: async (to, subject, body) => { sent.push({ to, subject, body }); return true; } };
  const { app, core } = createApp({ db, mailer, files, assets, appUrl: URL_, production: true, now: () => t, ...options });
  function person() {
    let jar = {};
    const go = async (method, path, form, headers = {}) => {
      const body = form instanceof FormData ? form : form && new URLSearchParams(form);
      const r = await app.request(URL_ + path, { method, body, headers: { origin: URL_, cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...headers } });
      for (const c of r.headers.getSetCookie()) { const [k, v] = c.split(';')[0].split('='); if (v && !/max-age=0/i.test(c)) jar[k] = v; else delete jar[k]; }
      return { status: r.status, to: r.headers.get('location'), headers: r.headers, text: await r.text() };
    };
    return { get: (p) => go('GET', p), post: (p, f = {}, h) => go('POST', p, f, h), clear: () => { jar = {}; }, jar: () => jar };
  }
  async function pair() {
    const d = person(), m = person();
    await d.post('/signup', { name: 'Daniel', email: 'daniel@example.test', password: 'long enough 1' });
    const home = (await d.post('/homes/new', { role: 'landlord', province: 'ON', label: 'Condo', rent: '2350', rent_day: '1', lease_end: '2027-04-30' })).to;
    const alone = (await d.get(home)).text, invite = alone.match(/\/invite\/[\w-]+/)[0], rev = Number(alone.match(/data-rev="(\d+)"/)[1]);
    const r = await m.post('/signup', { name: 'Maya', email: 'maya@example.test', password: 'long enough 2', next: invite }); assert.equal(r.to, invite);
    assert.equal((await m.post(invite)).to, home); assert.ok(JSON.parse((await d.get(`${home}/version`)).text).rev > rev, 'the page that was waiting refreshes'); return { d, m, home };
  }
  return { app, core, db, sent, person, pair, files, mailer, days: (n) => { t += n * 864e5; } };
}

export const PLACE = { title: 'Sunny <b>flat</b>', kind: 'Condo', bedrooms: '1', province: 'ON', basis: 'own', rent: '2300', available: '2027-02-01', area: 'West End', near: 'Christie station', address: '12 Hidden Lane', details: 'Quiet street', included: 'Heat' };
/** Dan has listed a place, and May might want it. */
export async function market(options) {
  const s = setup(options), join = async (n) => { const p = s.person(); await p.post('/signup', { name: `${n} Smith`, email: `${n.toLowerCase()}@example.test`, password: 'long enough 1' }); return p; };
  const day = (n) => addDays(s.core.today(), n), times = (...d) => Object.fromEntries(d.flatMap((n, i) => [[`date${i}`, day(n)], [`start${i}`, '09:00'], [`end${i}`, '10:00']]));
  const [dan, may] = [await join('Dan'), await join('May')], place = (await dan.post('/listings/new', PLACE)).to;
  const ask = async (p, more = {}) => (await p.post(`${place}/ask`, { message: 'Hello there', ...times(2, 3), ...more })).to;
  const step = (p, at, name, more = {}) => p.post(`${at}/${name}`, { seq: s.db.get('SELECT seq FROM enquiries WHERE id=?', Number(at.split('/').pop())).seq, ...more });
  return { ...s, join, dan, may, place, ask, step, times, day };
}
