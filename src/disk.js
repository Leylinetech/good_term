import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const PUBLIC = new URL('../public/', import.meta.url).pathname;
const TYPES = { css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', woff2: 'font/woff2', txt: 'text/plain; charset=utf-8', jpg: 'image/jpeg' };

/** Uploaded files, kept in a folder. */
export function diskFiles(dir) {
  mkdirSync(dir, { recursive: true });
  return {
    put: (key, body) => writeFile(join(dir, key), body, { mode: 0o600 }),
    get: (key) => readFile(join(dir, key)).catch(() => null),
    del: (keys) => Promise.all(keys.map((k) => rm(join(dir, k), { force: true }))),
  };
}
/** The app's own styles, scripts and fonts. */
export function diskAssets() {
  const map = new Map(), hash = createHash('sha256');
  for (const f of readdirSync(PUBLIC, { recursive: true, withFileTypes: true }).filter((x) => x.isFile())) {
    const path = join(f.parentPath, f.name), body = readFileSync(path); hash.update(body);
    map.set(path.slice(PUBLIC.length), { body, type: TYPES[f.name.split('.').pop()] ?? 'application/octet-stream' });
  }
  return { version: hash.digest('hex').slice(0, 10), get: (path) => map.get(path) ?? null };
}
