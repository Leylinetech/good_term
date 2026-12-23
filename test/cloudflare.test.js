// Runs every test again inside Cloudflare's own engine, then tries the version that goes online.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build } from 'esbuild';

const running = []; after(() => running.forEach((p) => { try { process.kill(-p.pid, 'SIGTERM'); } catch { /* already stopped */ } }));
const freePort = () => new Promise((ok) => { const s = createServer().listen(0, () => { const { port } = s.address(); s.close(() => ok(port)); }); });
/** Starts Cloudflare's local engine with a settings file, exactly as `npm run cloudflare` does. */
async function start(config, ...more) {
  const port = await freePort(), url = `http://localhost:${port}`; let log = '';
  const p = spawn(process.execPath, [resolve('node_modules/wrangler/bin/wrangler.js'), 'dev', '--config', config, '--port', port, '--inspector-port', await freePort(), '--persist-to', mkdtempSync(join(tmpdir(), 'cf-')), '--show-interactive-dev-session=false', ...more], { detached: true, env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' } });
  running.push(p); for (const o of [p.stdout, p.stderr]) o.on('data', (d) => { log += d; });
  for (let i = 0; i < 120; i++) { if (/Ready on/.test(log)) return url; if (p.exitCode !== null) break; await new Promise((ok) => setTimeout(ok, 250)); }
  throw new Error(`It did not start:\n${log}`);
}
const swaps = {
  'node:test': "export const list = []; export const test = (name, fn) => list.push({ name, fn }); export const after = () => {};",
  './host.js': "import { cloudDb, cloudFiles } from '../src/cloud.js'; let s; export const use = (x) => { s = x; }; export const openDb = () => cloudDb(s); export const openFiles = () => cloudFiles(s); export const assets = { version: 'test', get: () => null };",
};
const swap = { name: 'swap', setup(b) {
  b.onResolve({ filter: /^(node:test|\.\/host\.js)$/ }, (a) => ({ path: a.path, namespace: 'swap' }));
  b.onLoad({ filter: /.*/, namespace: 'swap' }, (a) => ({ contents: swaps[a.path], resolveDir: import.meta.dirname }));
} };
const entry = `import { DurableObject } from 'cloudflare:workers'; import { list } from 'node:test'; import { use } from './host.js'; import './core.test.js'; import './app.test.js'; import './listings.test.js'; import './profiles.test.js'; import './rules.test.js'; import './places.test.js'; import './together.test.js'; import './openings.test.js'; import './checks.test.js';
export class Box extends DurableObject { async fetch(r) { use(this.ctx.storage); try { await list[Number(new URL(r.url).pathname.slice(1))].fn(); return new Response('ok'); } catch (e) { return new Response(e.stack, { status: 500 }); } } }
export default { fetch(r, env) { const p = new URL(r.url).pathname; return p === '/' ? Response.json(list.map((t) => t.name)) : env.BOX.get(env.BOX.idFromName(p)).fetch(r); } };`;

const dir = mkdtempSync(join(tmpdir(), 'suite-'));
await build({ stdin: { contents: entry, resolveDir: import.meta.dirname }, plugins: [swap], bundle: true, outfile: join(dir, 'suite.js'), format: 'esm', target: 'es2024', platform: 'node', external: ['cloudflare:*', 'node:*'] });
writeFileSync(join(dir, 'wrangler.json'), JSON.stringify({ name: 'suite', main: 'suite.js', compatibility_date: '2026-12-01', compatibility_flags: ['nodejs_compat'], durable_objects: { bindings: [{ name: 'BOX', class_name: 'Box' }] }, migrations: [{ tag: 'v1', new_sqlite_classes: ['Box'] }] }));
const [suite, open, shut] = await Promise.all([start(join(dir, 'wrangler.json')), start(resolve('wrangler.toml'), '--var', 'SIGNUP_CODE:maple-1234', '--test-scheduled'), start(resolve('wrangler.toml'))]);

const names = await (await fetch(suite)).json(); assert.ok(names.length > 25);
names.forEach((name, i) => test(`on Cloudflare: ${name}`, async () => assert.equal(await (await fetch(`${suite}/${i}`)).text(), 'ok')));

test('the Cloudflare version signs people up, keeps their data and stays closed without a code', async () => {
  const person = { name: 'Maya', email: 'maya@example.test', password: 'long enough 1' }, text = async (u, o) => (await fetch(u, o)).text();
  const post = (at, path, f, cookie = '') => fetch(at + path, { method: 'POST', redirect: 'manual', body: f instanceof FormData ? f : new URLSearchParams(f), headers: { origin: at, cookie } });
  assert.equal(await text(`${open}/healthz`), 'ok'); assert.match(await text(`${shut}/healthz`), /SIGNUP_CODE/);
  assert.equal((await post(shut, '/signup', { ...person, code: '' })).status, 400); assert.equal((await post(open, '/signup', { ...person, code: 'nope' })).status, 400);
  const r = await post(open, '/signup', { ...person, code: 'maple-1234' }); assert.equal(r.status, 303); const cookie = r.headers.get('set-cookie').split(';')[0];
  const home = (await post(open, '/homes/new', { role: 'renter', label: 'Flat', rent: '1500', rent_day: '1', lease_end: '' }, cookie)).headers.get('location');
  const page = await text(open + home, { headers: { cookie } }); assert.match(page, /Invite your landlord/); assert.ok(page.includes(`${open}/invite/`));
  const pdf = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(9 * 1024 * 1024, 65)]), f = new FormData(); f.set('file', new File([pdf], 'lease.pdf')); assert.equal((await post(open, `${home}/files`, f, cookie)).status, 303);
  assert.ok(pdf.equals(Buffer.from(await (await fetch(`${open}${home}/files/1`, { headers: { cookie } })).arrayBuffer())), 'a 9 MB lease comes back unchanged');
  const font = await fetch(`${open}/assets/fonts/figtree.woff2?v=1`); assert.equal(font.status, 200); assert.match(font.headers.get('cache-control'), /immutable/); assert.equal((await fetch(`${open}/assets/nope.css`)).status, 404);
  assert.equal((await fetch(`${open}/__scheduled?cron=7+*+*+*+*`)).status, 200);
});
