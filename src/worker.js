// Runs the app on Cloudflare. src/server.js runs the same app on an ordinary server.
import { DurableObject } from 'cloudflare:workers';
import { randomUUID } from 'node:crypto';
import { createApp } from './app.js';
import { cloudDb, cloudFiles } from './cloud.js';
import { runJobs } from './jobs.js';
import { createPlaces } from './places.js';
import { createMailer } from './mail.js';

/** The whole app and its database live in one of these, so everyone always sees the same data. */
export class GoodTerms extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.db = cloudDb(ctx.storage); this.files = cloudFiles(ctx.storage);
    // Without email set up, say nothing in the logs: these messages name people.
    this.mailer = createMailer({ key: env.MAIL_API_KEY, from: env.MAIL_FROM, log: { info() {}, error: (...a) => console.error(...a) } });
  }
  open(appUrl) {
    if (this.appUrl !== appUrl) {
      this.appUrl = appUrl; this.ctx.storage.kv.put('url', appUrl);
      const { env, db, files, mailer } = this;
      // With no code set, nobody can sign up. Better closed by mistake than open by mistake.
      this.live = createApp({ db, files, mailer, appUrl, production: appUrl.startsWith('https:'), ipHeader: 'x-visitor', signupCode: env.SIGNUP_CODE || randomUUID(), moderator: env.MODERATOR_EMAIL, references: env.REFERENCES === 'on', assets: { version: env.VERSION?.id?.slice(0, 10) ?? 'dev', get: () => null } });
    }
    return this.live;
  }
  fetch(req) { return this.open(new URL(req.url).origin).app.fetch(req); }
  async hourly() {
    const url = this.ctx.storage.kv.get('url'); if (!url) return;
    await runJobs({ core: this.open(url).core, mailer: this.mailer, appUrl: url, places: createPlaces() });
  }
}
const home = (env) => env.APP.get(env.APP.idFromName('main'), { locationHint: 'enam' }); // eastern North America

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/assets/')) {
      const r = await env.ASSETS.fetch(new Request(new URL(url.pathname.slice('/assets'.length), url))), out = new Response(r.body, r);
      out.headers.set('x-content-type-options', 'nosniff'); if (r.ok) out.headers.set('cache-control', url.searchParams.has('v') ? 'public, max-age=31536000, immutable' : 'public, max-age=3600');
      return out;
    }
    if (url.pathname === '/healthz' && !env.SIGNUP_CODE) return new Response('Running, but nobody can sign up yet: add a secret named SIGNUP_CODE.');
    const inner = new Request(req); inner.headers.set('x-visitor', req.headers.get('cf-connecting-ip') ?? '');
    return home(env).fetch(inner);
  },
  scheduled: (_, env, ctx) => ctx.waitUntil(home(env).hourly()),
};
