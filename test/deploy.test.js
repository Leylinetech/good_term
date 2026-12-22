import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Runs the real script against a stand-in for Fly.io's tool that only writes down what it was asked to do.
function run({ apps = '', volumes = '[]', fail = '', env = {}, health = 'ok' } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'deploy-')), log = join(dir, 'log'); writeFileSync(log, '');
  const tool = (name, body) => { writeFileSync(join(dir, name), `#!/usr/bin/env bash\n${body}`); chmodSync(join(dir, name), 0o755); };
  tool('flyctl', `echo "$*" >> '${log}'\n[ "$1 $2" = '${fail}' ] && exit 1\ncase "$1 $2" in "apps list") echo '${apps}';; "orgs list") echo '{"personal":"Me"}';; "volumes list") echo '${volumes}';; "secrets import") echo "stdin: $(cat)" >> '${log}';; esac\nexit 0`);
  tool('curl', `echo '${health}'`);
  const r = spawnSync('bash', ['scripts/deploy.sh'], { encoding: 'utf8', env: { PATH: `${dir}:${process.env.PATH}`, FLY_API_TOKEN: 'x', SIGNUP_CODE: 'maple-1234', TRIES: '2', WAIT: '0', ...env } });
  return { ok: r.status === 0, out: r.stdout + r.stderr, log: readFileSync(log, 'utf8') };
}
const app = readFileSync('fly.toml', 'utf8').match(/^app = "(.*)"$/m)[1];

test('the first time, it creates the app and one Toronto volume, then deploys', () => {
  const r = run(); assert.ok(r.ok, r.out); assert.match(r.log, new RegExp(`apps create ${app} --org personal`)); assert.match(r.log, /volumes create data .*--region yyz --size 1/);
  assert.match(r.log, /stdin: SIGNUP_CODE=maple-1234/); assert.match(r.log, /deploy .*--ha=false/); assert.ok(!r.out.includes('maple-1234')); assert.match(r.out, new RegExp(`https://${app}.fly.dev`));
});
test('after that, it keeps the same app and data', () => { const r = run({ apps: app, volumes: '[{"name":"data"}]' }); assert.ok(r.ok, r.out); assert.ok(!/create/.test(r.log)); });
test('a failed lookup never creates anything', () => { for (const fail of ['apps list', 'volumes list']) { const r = run({ fail, apps: app }); assert.ok(!r.ok); assert.ok(!/create|deploy/.test(r.log), fail); } });
test('it stops when a secret is missing or the site does not answer', () => {
  for (const env of [{ FLY_API_TOKEN: '' }, { SIGNUP_CODE: '' }, { SIGNUP_CODE: 'has "quotes"' }]) { const r = run({ env }); assert.ok(!r.ok); assert.equal(r.log, ''); }
  const r = run({ health: 'nope' }); assert.ok(!r.ok); assert.match(r.out, /not answering/);
});
