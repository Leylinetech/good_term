import { serve } from '@hono/node-server';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createApp } from './app.js';
import { openDb } from './db.js';
import { diskAssets, diskFiles } from './disk.js';
import { runJobs } from './jobs.js';
import { createMailer } from './mail.js';
import { createPlaces } from './places.js';

const env = process.env, production = env.NODE_ENV === 'production', port = Number(env.PORT ?? 3000), dataDir = env.DATA_DIR ?? './data';
if (production && !/^https:\/\//.test(env.APP_URL ?? '')) { console.error('Set APP_URL to the public address, such as https://goodterms.example'); process.exit(1); }
const appUrl = (env.APP_URL ?? `http://localhost:${port}`).replace(/\/+$/, '');
mkdirSync(dataDir, { recursive: true });
const db = openDb(join(dataDir, 'good-terms.db')), mailer = createMailer({ key: env.MAIL_API_KEY, from: env.MAIL_FROM });
const { app, core } = createApp({ db, mailer, files: diskFiles(join(dataDir, 'files')), assets: diskAssets(), appUrl, production, ipHeader: env.CLIENT_IP_HEADER, signupCode: env.SIGNUP_CODE, moderator: env.MODERATOR_EMAIL, references: env.REFERENCES === 'on' });
const server = serve({ fetch: app.fetch, port }, () => console.log(`Good Terms is running at ${appUrl}${mailer.enabled ? '' : ' (email not set up, so messages print here)'}`));
const jobs = () => runJobs({ core, mailer, appUrl, places: createPlaces() }).catch((e) => console.error('Reminders failed', e));
jobs(); const timer = setInterval(jobs, 36e5);
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { clearInterval(timer); server.close(() => { db.close(); process.exit(0); }); setTimeout(() => process.exit(0), 5000).unref(); });
