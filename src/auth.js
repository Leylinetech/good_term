import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { UserError, text } from './core.js';

const kdf = promisify(scrypt), COST = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const sha = (s) => createHash('sha256').update(s).digest('hex');
const SESSION_MS = 30 * 864e5;

async function hashPassword(pw) {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await kdf(pw, salt, 32, COST)).toString('hex')}`;
}
async function checkPassword(pw, stored) {
  const [salt, hash] = stored.split(':').map((h) => Buffer.from(h, 'hex'));
  return timingSafeEqual(await kdf(pw, salt, 32, COST), hash);
}
const password = (v) => {
  const s = String(v ?? '');
  if (s.length < 10) throw new UserError('Please use a password of at least 10 characters.');
  if (s.length > 200) throw new UserError('Please use a password under 200 characters.');
  return s;
};

/** Counts tries per key in memory. Enough for one server. */
export function createLimiter(now) {
  const hits = new Map();
  return (key, max, ms) => {
    const t = now(), list = (hits.get(key) ?? []).filter((x) => x > t - ms);
    if (list.length >= max) throw new UserError('Too many tries. Please wait a few minutes and try again.');
    list.push(t); hits.set(key, list);
    if (hits.size > 5000) for (const [k, v] of hits) if (v.at(-1) < t - 36e5) hits.delete(k);
  };
}

export function createAuth(db, now) {
  let decoy; // so an unknown email takes as long to refuse as a wrong password
  function startSession(userId) {
    const t = randomBytes(32).toString('base64url');
    db.run('DELETE FROM sessions WHERE expires<?', now());
    db.run('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)', sha(t), userId, now() + SESSION_MS);
    return t;
  }
  return {
    maxAge: SESSION_MS / 1000,
    async signUp(f) {
      const name = text(f.name, 60, 'your name'), email = text(f.email, 200, 'your email'), pass = await hashPassword(password(f.password));
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new UserError('Please enter a valid email address.');
      if (db.get('SELECT 1 FROM users WHERE email=?', email)) throw new UserError('That email already has an account. Please sign in.');
      return startSession(Number(db.run('INSERT INTO users(email,name,pass,created) VALUES(?,?,?,?)', email, name, pass, now()).lastInsertRowid));
    },
    async signIn(f) {
      const u = db.get('SELECT * FROM users WHERE email=?', String(f.email ?? '').trim());
      decoy ??= await hashPassword(randomBytes(8).toString('hex'));
      const ok = await checkPassword(String(f.password ?? '').slice(0, 200), u?.pass ?? decoy);
      if (!u?.pass || !ok) throw new UserError("That email and password don't match.");
      return startSession(u.id);
    },
    user: (t) => (t ? db.get('SELECT u.id, u.name, u.email FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.hash=? AND s.expires>?', sha(t), now()) : null) ?? null,
    signOut: (t) => t && db.run('DELETE FROM sessions WHERE hash=?', sha(t)),
    startReset(email) {
      const u = db.get('SELECT * FROM users WHERE email=?', String(email ?? '').trim());
      if (!u) return null;
      const t = randomBytes(32).toString('base64url');
      db.run('DELETE FROM resets WHERE user_id=?', u.id);
      db.run('INSERT INTO resets VALUES(?,?,?)', sha(t), u.id, now() + 36e5);
      return { user: u, token: t };
    },
    async finishReset(t, pw) {
      const pass = await hashPassword(password(pw));
      return db.tx(() => {
        const r = db.get('SELECT * FROM resets WHERE hash=? AND expires>?', sha(t), now());
        if (!r) throw new UserError('This link has expired or was already used. Please ask for a new one.');
        db.run('UPDATE users SET pass=? WHERE id=?', pass, r.user_id);
        db.run('DELETE FROM resets WHERE user_id=?', r.user_id); db.run('DELETE FROM sessions WHERE user_id=?', r.user_id);
        return startSession(r.user_id);
      });
    },
  };
}
