import { DatabaseSync } from 'node:sqlite';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY, email TEXT UNIQUE COLLATE NOCASE, name TEXT NOT NULL, pass TEXT, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS resets(hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS homes(
  id INTEGER PRIMARY KEY, label TEXT NOT NULL, address TEXT NOT NULL DEFAULT '', rent_cents INTEGER NOT NULL, rent_day INTEGER NOT NULL,
  lease_end TEXT, closed INTEGER NOT NULL DEFAULT 0, rev INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS members(
  home_id INTEGER NOT NULL REFERENCES homes(id), user_id INTEGER NOT NULL REFERENCES users(id),
  role TEXT NOT NULL CHECK(role IN ('renter','landlord')), joined INTEGER NOT NULL, last_read INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(home_id, role), UNIQUE(home_id, user_id));
CREATE TABLE IF NOT EXISTS invites(token TEXT PRIMARY KEY, home_id INTEGER NOT NULL UNIQUE REFERENCES homes(id), role TEXT NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS items(
  id INTEGER PRIMARY KEY, home_id INTEGER NOT NULL REFERENCES homes(id), kind TEXT NOT NULL CHECK(kind IN ('repair','visit')),
  title TEXT NOT NULL, room TEXT NOT NULL, details TEXT NOT NULL DEFAULT '', urgent INTEGER NOT NULL DEFAULT 0,
  stage TEXT NOT NULL, due TEXT, seq INTEGER NOT NULL DEFAULT 1, slots TEXT NOT NULL DEFAULT '[]', slot TEXT, booked_ref TEXT,
  created INTEGER NOT NULL, updated INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS items_home ON items(home_id, stage);
CREATE TABLE IF NOT EXISTS events(
  id INTEGER PRIMARY KEY, item_id INTEGER NOT NULL REFERENCES items(id), user_id INTEGER REFERENCES users(id), text TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS events_item ON events(item_id);
CREATE TABLE IF NOT EXISTS commitments(
  id INTEGER PRIMARY KEY, home_id INTEGER NOT NULL REFERENCES homes(id), user_id INTEGER NOT NULL REFERENCES users(id),
  category TEXT NOT NULL, ref TEXT NOT NULL UNIQUE, kept INTEGER NOT NULL, days_late INTEGER NOT NULL DEFAULT 0,
  label TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '', excused INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'counted' CHECK(status IN ('counted','claimed','disputed')), at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS commitments_user ON commitments(user_id, home_id);
CREATE TABLE IF NOT EXISTS praise(
  item_id INTEGER NOT NULL REFERENCES items(id), from_id INTEGER NOT NULL REFERENCES users(id), to_id INTEGER NOT NULL REFERENCES users(id),
  word TEXT NOT NULL, PRIMARY KEY(item_id, from_id));
CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY, home_id INTEGER NOT NULL REFERENCES homes(id), user_id INTEGER NOT NULL REFERENCES users(id), body TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS messages_home ON messages(home_id, id);
CREATE TABLE IF NOT EXISTS lease_answers(home_id INTEGER NOT NULL REFERENCES homes(id), user_id INTEGER NOT NULL REFERENCES users(id), answer TEXT NOT NULL, PRIMARY KEY(home_id, user_id));
CREATE TABLE IF NOT EXISTS rents(
  home_id INTEGER NOT NULL REFERENCES homes(id), period TEXT NOT NULL, due TEXT NOT NULL, paid_on TEXT NOT NULL,
  by_id INTEGER NOT NULL REFERENCES users(id), agreed INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(home_id, period));
CREATE TABLE IF NOT EXISTS changes(id INTEGER PRIMARY KEY AUTOINCREMENT, home_id INTEGER NOT NULL UNIQUE REFERENCES homes(id), by_id INTEGER NOT NULL REFERENCES users(id), data TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS files(
  id INTEGER PRIMARY KEY, home_id INTEGER NOT NULL REFERENCES homes(id), item_id INTEGER REFERENCES items(id), user_id INTEGER NOT NULL REFERENCES users(id),
  name TEXT NOT NULL, type TEXT NOT NULL, size INTEGER NOT NULL, key TEXT NOT NULL UNIQUE, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS shares(
  id INTEGER PRIMARY KEY, token TEXT NOT NULL UNIQUE, user_id INTEGER NOT NULL REFERENCES users(id), role TEXT NOT NULL, hidden TEXT NOT NULL DEFAULT '[]', expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS mail_log(ref TEXT PRIMARY KEY, at INTEGER NOT NULL);
`;

export function openDb(path) {
  const raw = new DatabaseSync(path);
  raw.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
  raw.exec(SCHEMA);
  const cache = new Map();
  const q = (sql) => { let s = cache.get(sql); if (!s) cache.set(sql, (s = raw.prepare(sql))); return s; };
  let depth = 0;
  return {
    get: (sql, ...a) => q(sql).get(...a),
    all: (sql, ...a) => q(sql).all(...a),
    run: (sql, ...a) => q(sql).run(...a),
    /** All-or-nothing. A nested call joins the outer transaction. */
    tx(fn) {
      if (depth) return fn();
      raw.exec('BEGIN IMMEDIATE'); depth++;
      try { const r = fn(); raw.exec('COMMIT'); return r; } catch (e) { raw.exec('ROLLBACK'); throw e; } finally { depth--; }
    },
    close: () => raw.close(),
  };
}
