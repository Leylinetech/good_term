// Copies the database safely while the app is running, plus every uploaded file.
import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const dir = process.env.DATA_DIR ?? './data', to = resolve(process.argv[2] ?? `backup-${new Date().toISOString().replace(/[:.]/g, '-')}`);
if (existsSync(to)) { console.error(`${to} already exists. Choose another folder.`); process.exit(1); }
mkdirSync(to, { recursive: true, mode: 0o700 });
const db = new DatabaseSync(join(dir, 'good-terms.db'));
db.prepare('VACUUM INTO ?').run(join(to, 'good-terms.db')); db.close();
if (existsSync(join(dir, 'files'))) cpSync(join(dir, 'files'), join(to, 'files'), { recursive: true });
console.log(`Backup saved to ${to}`);
