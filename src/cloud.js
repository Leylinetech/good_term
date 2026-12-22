import { SCHEMA } from './schema.js';

/** The same database calls as src/db.js, on Cloudflare's built-in SQLite. */
export function cloudDb(storage) {
  const { sql } = storage; sql.exec(SCHEMA);
  let depth = 0;
  return {
    get: (q, ...a) => sql.exec(q, ...a).toArray()[0],
    all: (q, ...a) => sql.exec(q, ...a).toArray(),
    run(q, ...a) { sql.exec(q, ...a).toArray(); return sql.exec('SELECT changes() AS changes, last_insert_rowid() AS lastInsertRowid').one(); },
    tx(fn) { if (depth) return fn(); depth++; try { return storage.transactionSync(fn); } finally { depth--; } },
    close() {},
  };
}
const PART = 1024 * 1024; // one row can hold at most 2 MB
/** Uploaded files, kept in the same database in 1 MB parts. */
export function cloudFiles(storage) {
  const { sql } = storage; sql.exec('CREATE TABLE IF NOT EXISTS blobs(key TEXT NOT NULL, part INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY(key, part))');
  return {
    async put(key, body) { storage.transactionSync(() => { for (let i = 0; i * PART < body.length; i++) sql.exec('INSERT INTO blobs VALUES(?,?,?)', key, i, new Uint8Array(body.subarray(i * PART, (i + 1) * PART)).buffer); }); },
    async get(key) { const parts = sql.exec('SELECT data FROM blobs WHERE key=? ORDER BY part', key).toArray(); return parts.length ? Buffer.concat(parts.map((p) => Buffer.from(p.data))) : null; },
    async del(keys) { for (const k of keys) sql.exec('DELETE FROM blobs WHERE key=?', k); },
  };
}
