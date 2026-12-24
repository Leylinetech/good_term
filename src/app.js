import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { createAuth, createLimiter } from './auth.js';
import { UserError, createCore, text, turnRole } from './core.js';
import { rulesFor } from './rules.js';
import { createPlaces } from './places.js';
import { cleanJpeg } from './jpeg.js';
import * as pages from './listing-views.js';
import * as openingPages from './opening-views.js';
import { createListings } from './listings.js';
import * as profilePages from './profile-views.js';
import { createProfiles } from './profiles.js';
import { KINDS, PHOTOS, createChecks } from './checks.js';
import { addDays } from './dates.js';
import * as checkPages from './check-views.js';
import { homePage } from './home-page.js';
import * as together from './people-views.js';
import * as views from './views.js';

/** For pages with a map, and for the map's background worker, which fetches the map itself. */
const MAP_RULES = "default-src 'none'; img-src 'self' data: blob:; style-src 'self'; script-src 'self'; worker-src 'self' blob:; font-src 'self'; connect-src 'self' https://tiles.openfreemap.org; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";
const MAX_FILE = 10 * 1024 * 1024, MAX_FILES = 300;

/** Trusts the file's own bytes, not its name or the type the browser claims. */
function sniff(b) {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  if (b.toString('latin1', 0, 5) === '%PDF-') return 'application/pdf';
  return null;
}
const localPath = (p) => (/^\/(?![/\\])[\w/-]*$/.test(p ?? '') ? p : '');

export function createApp({ db, mailer, files, assets, appUrl, production = false, ipHeader = '', signupCode = '', moderator = '', references = false, now = Date.now, places = createPlaces() }) {
  const core = createCore(db, now), listings = createListings(core), profiles = createProfiles(core, listings, { references }), { openings } = listings, checks = createChecks(core), auth = createAuth(db, now), limit = createLimiter(now), app = new Hono();
  const host = new URL(appUrl).host, COOKIE = production ? '__Host-session' : 'session', cookie = { path: '/', httpOnly: true, sameSite: 'Lax', secure: production };
  /** While testing privately, new people need the code or a working invitation. */
  const needsCode = (next) => Boolean(signupCode) && !core.invite(/^\/invite\/([\w-]+)$/.exec(next ?? '')?.[1] ?? '');
  const sameText = (a, b) => { const [x, y] = [a, b].map((v) => createHash('sha256').update(String(v ?? '').trim()).digest()); return timingSafeEqual(x, y); };
  const ip = (c) => (ipHeader && c.req.header(ipHeader)) || 'local';

  app.use(async (c, next) => {
    await next();
    const h = c.res.headers;
    h.set('content-security-policy', h.get('content-security-policy') ?? "default-src 'none'; img-src 'self'; style-src 'self'; script-src 'self'; font-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
    h.set('x-content-type-options', 'nosniff'); h.set('referrer-policy', 'same-origin'); h.set('x-frame-options', 'DENY');
    if (production) h.set('strict-transport-security', 'max-age=31536000');
    if (!h.has('cache-control')) h.set('cache-control', 'no-store');
  });
  app.get('/healthz', (c) => { db.get('SELECT 1'); return c.text('ok'); });
  app.get('/robots.txt', (c) => c.text('User-agent: *\nAllow: /$\nDisallow: /\n'));
  app.get('/assets/:path{.+}', (c) => {
    const a = assets.get(c.req.param('path')); if (/worker\.mjs$/.test(c.req.path)) c.header('content-security-policy', MAP_RULES);
    return a ? c.body(a.body, 200, { 'content-type': a.type, 'cache-control': production ? 'public, max-age=31536000, immutable' : 'no-cache' }) : c.notFound();
  });
  // Forms may only be sent from this site's own pages.
  app.use(async (c, next) => {
    if (!['GET', 'HEAD'].includes(c.req.method)) {
      let from = ''; try { from = new URL(c.req.header('origin') ?? '').host; } catch { /* missing or "null" */ }
      if (from !== host) return c.html(render(c, 'Not sent', views.problem('That was not sent', 'Please open Good Terms directly and try again.')), 403);
    }
    c.set('user', auth.user(getCookie(c, COOKIE)));
    await next();
  });
  app.use(bodyLimit({ maxSize: MAX_FILE + 1024 * 1024, onError: (c) => c.html(render(c, 'Too large', views.problem('That file is too large', 'Files can be up to 10 MB.')), 413) }));

  /** Everything waiting on one person, in every home, enquiry and roommate conversation. */
  const waitingFor = (u) => listings.waiting(u) + openings.waiting(u) + core.homesOf(u).reduce((n, h) => n + core.waiting(h.id, u), 0);
  function render(c, title, body, more = {}) {
    const flash = getCookie(c, 'flash'); if (flash) deleteCookie(c, 'flash', { path: '/' });
    const user = c.get('user');
    // Only pages with a map may talk to the map service, and only to it.
    if (more.map) c.header('content-security-policy', MAP_RULES);
    return views.page({ title, body, user, waiting: user ? waitingFor(user.id) : 0, path: c.req.path, flash, version: assets.version, ...more });
  }
  const show = (c, title, body, more) => c.html(render(c, title, body, more));
  const back = (c, path, flash) => { if (flash) setCookie(c, 'flash', flash, { ...cookie, maxAge: 30 }); return c.redirect(path, 303); };
  const form = (c) => c.req.parseBody({ all: true });
  const enter = (c, t, next) => { setCookie(c, COOKIE, t, { ...cookie, maxAge: auth.maxAge }); return c.redirect(localPath(next) || '/homes', 303); };
  const slots = (f) => [0, 1, 2].map((n) => ({ date: f[`date${n}`], start: f[`start${n}`], end: f[`end${n}`] }));
  /** Lets the other side know, without putting private details in the email. Pass a list to choose who hears. */
  function tell(homeId, userId, subject, line, tab = '', list) {
    const v = core.view(homeId, userId);
    for (const p of list ?? v.them.filter((x) => x.lease || !tab)) if (p.email && p.user_id !== userId) void mailer.send(p.email, subject, `Hi ${p.name},\n\n${v.me.name} ${line}\n\n${appUrl}/h/${homeId}${tab}\n`);
  }

  app.onError((e, c) => {
    if (!(e instanceof UserError)) { console.error(e); return c.html(render(c, 'Something went wrong', views.problem('Something went wrong', 'Your last step may not have been saved. Please go back and check.')), 500); }
    let ref = null; try { const u = new URL(c.req.header('referer') ?? ''); if (u.host === host) ref = u.pathname; } catch { /* none */ }
    return c.html(render(c, 'Please check', views.problem('Please check that', e.message, ref)), 400);
  });
  const missing = (c) => c.html(render(c, 'Not found', views.problem('We can\'t find that page', 'It may have moved, expired, or belong to someone else.')), 404);
  app.notFound(missing);

  // ---- Accounts ----
  app.get('/', (c) => (c.get('user') ? c.redirect('/homes') : show(c, 'Renting, shared fairly', homePage({ code: needsCode('') }), { wide: true, about: 'One shared place for a renter and a landlord in Canada. Find a home, sort out repairs, and get credit for the promises you keep.' })));
  app.get('/signup', (c) => { const next = localPath(c.req.query('next')); return show(c, 'Create an account', views.signUp(next, needsCode(next)), { street: true }); });
  app.get('/login', (c) => show(c, 'Sign in', views.signIn(localPath(c.req.query('next'))), { street: true }));
  app.post('/signup', async (c) => { limit(`up:${ip(c)}`, 20, 36e5); const f = await form(c);
    if (needsCode(f.next) && !sameText(f.code, signupCode)) throw new UserError("That sign-up code isn't right.");
    return enter(c, await auth.signUp(f), f.next); });
  app.post('/login', async (c) => { const f = await form(c); limit(`in:${String(f.email).toLowerCase()}`, 10, 9e5); limit(`inip:${ip(c)}`, 60, 9e5); return enter(c, await auth.signIn(f), f.next); });
  app.post('/logout', (c) => { auth.signOut(getCookie(c, COOKIE)); deleteCookie(c, COOKIE, cookie); return c.redirect('/', 303); });
  app.get('/forgot', (c) => show(c, 'Reset your password', views.forgot(mailer.enabled), { street: true }));
  app.post('/forgot', async (c) => {
    const f = await form(c); limit(`forgot:${ip(c)}`, 10, 36e5); limit(`forgot:${String(f.email).toLowerCase()}`, 3, 36e5);
    const r = auth.startReset(f.email);
    if (r) void mailer.send(r.user.email, 'Reset your Good Terms password', `Hi ${r.user.name},\n\nUse this link within an hour to choose a new password:\n${appUrl}/reset/${r.token}\n\nIf you didn't ask for this, you can ignore it.\n`);
    return back(c, '/login', 'If that email has an account, a link is on its way.');
  });
  app.get('/reset/:token', (c) => show(c, 'Choose a new password', views.reset(c.req.param('token'))));
  app.post('/reset/:token', async (c) => { limit(`reset:${ip(c)}`, 20, 36e5); return enter(c, await auth.finishReset(c.req.param('token'), (await form(c)).password)); });

  // ---- Links that work without an account ----
  app.get('/invite/:token', (c) => { const i = core.invite(c.req.param('token')); return i ? show(c, 'Invitation', (i.co ? together : views).invitation(i, c.get('user'), c.req.param('token')), { street: true }) : missing(c); });
  app.get('/s/:token', (c) => { const s = core.shared(c.req.param('token')); if (!s) return missing(c); c.header('x-robots-tag', 'noindex'); return show(c, 'Shared record', views.sharedRecord(s), { street: true, role: s.role }); });

  app.get('/reference/:token', (c) => { const r = profiles.asked(c.req.param('token')); if (!r) return missing(c); c.header('x-robots-tag', 'noindex'); return show(c, 'A reference', profilePages.askReference(r, c.req.param('token')), { street: true }); });
  app.post('/reference/:token', async (c) => {
    limit(`ref:${ip(c)}`, 20, 36e5); const r = profiles.answerReference(c.req.param('token'), await form(c), c.get('user')?.id), to = db.get('SELECT name, email FROM users WHERE id=?', r.user_id);
    if (to.email) void mailer.send(to.email, 'Your reference is ready', `Hi ${to.name},\n\nSomeone answered your reference request. Only you can see it until you choose to show it.\n\n${appUrl}/profile/${r.role}\n`);
    return show(c, 'Thank you', profilePages.thanks, { street: true });
  });

  // ---- Everything below needs an account ----
  app.use(async (c, next) => { if (!c.get('user')) return c.redirect(c.req.method === 'GET' && localPath(c.req.path) ? `/login?next=${encodeURIComponent(c.req.path)}` : '/login', 303); await next(); });
  app.post('/invite/:token', (c) => {
    const u = c.get('user').id, co = core.invite(c.req.param('token'))?.co, id = core.acceptInvite(c.req.param('token'), u);
    if (co) { profiles.keep(id, u); tell(id, u, 'Someone joined your home', 'joined your home on Good Terms.', '', core.peopleIn(id)); return back(c, `/h/${id}`, "You've joined. Everyone in this home can see what you add here."); }
    profiles.keep(id); tell(id, c.get('user').id, 'You\'re both on Good Terms', 'joined your home.'); return back(c, `/h/${id}`, 'You\'ve joined. Everything here is shared between the two of you.');
  });
  app.get('/homes', (c) => { const u = c.get('user'); const list = core.homesOf(u.id).map((h) => { core.sweep(h.id); return { ...h, waiting: core.waiting(h.id, u.id) }; });
    return show(c, 'My homes', views.homes(list, pages.yours(listings.yours(u.id), core.today(), openingPages.yours({ toAnswer: openings.toAnswer(u.id), asked: openings.asked(u.id) })))); });
  app.get('/homes/new', (c) => show(c, 'Add a home', views.newHome()));
  app.post('/homes/new', async (c) => { const f = await form(c); return c.redirect(`/h/${core.createHome(c.get('user').id, f.role, f)}`, 303); });

  app.get('/account', (c) => show(c, 'Your account', views.account(c.get('user'), isModerator(c))));
  app.post('/account/name', async (c) => { db.run('UPDATE users SET name=? WHERE id=?', text((await form(c)).name, 60, 'your name'), c.get('user').id); return back(c, '/account', 'Saved.'); });
  app.get('/account/export', (c) => {
    const u = c.get('user'), mine = (sql) => db.all(sql, u.id);
    c.header('content-disposition', 'attachment; filename="good-terms-data.json"');
    return c.json({ account: u, homes: core.homesOf(u.id), record: mine('SELECT * FROM commitments WHERE user_id=?'), praise_received: mine('SELECT item_id, word FROM praise WHERE to_id=?'), messages_sent: mine('SELECT * FROM messages WHERE user_id=?'), profiles: mine('SELECT role, shown, hidden, updated FROM profiles WHERE user_id=?'), references: mine('SELECT role, answers, shown FROM profile_references WHERE user_id=?'), viewings_and_answers: mine('SELECT * FROM enquiry_marks WHERE user_id=?'), promises: mine('SELECT * FROM home_promises WHERE user_id=?'), roommate_openings: mine('SELECT o.stage, o.share_cents, o.on_lease, o.note, o.expires FROM openings o JOIN enquiries e ON e.id=o.enquiry_id WHERE e.renter_id=?'), roommate_messages_sent: mine('SELECT ask_id, body, at FROM opening_messages WHERE step=0 AND user_id=?'), move_checks: mine('SELECT home_id, kind, room, state, note, at FROM check_entries WHERE user_id=?'), move_check_answers: mine('SELECT home_id, kind, agree, note, at FROM check_answers WHERE user_id=?'), renting_together: mine('SELECT home_id, lease, joined, left_at FROM co_renters WHERE user_id=?'), people_invited: mine('SELECT home_id, name, lease FROM co_invites WHERE by_id=?'), changes_agreed: mine('SELECT change_id FROM change_votes WHERE user_id=?'), listings: mine('SELECT * FROM listings WHERE user_id=?'), listing_locations: mine('SELECT listing_id, lat, lng FROM listing_spots WHERE listing_id IN (SELECT id FROM listings WHERE user_id=?)'), enquiries: mine('SELECT * FROM enquiries WHERE renter_id=?'), enquiry_messages_sent: mine('SELECT * FROM enquiry_messages WHERE user_id=?'),
      activity: mine('SELECT * FROM events WHERE user_id=?'), rent_dates_entered: mine('SELECT * FROM rents WHERE by_id=?'), lease_answers: mine('SELECT * FROM lease_answers WHERE user_id=?'), files_added: mine('SELECT id, home_id, name, type, size, at FROM files WHERE user_id=?') });
  });
  app.post('/account/delete', async (c) => {
    const u = c.get('user'); limit(`in:${u.email.toLowerCase()}`, 10, 9e5); await auth.signIn({ email: u.email, password: (await form(c)).password });
    const keys = db.tx(() => {
      profiles.forget(u.id); const gone = listings.forget(u.id);
      for (const h of core.homesOf(u.id)) {
        const v = core.view(h.id, u.id), others = v.people.length > 1;
        if (!h.closed && v.me.role === 'renter' && (!v.me.lead || v.mates.some((p) => p.lease))) { core.leave(h.id, u.id); continue; } // the others are staying
        db.run('DELETE FROM change_votes WHERE change_id IN (SELECT id FROM changes WHERE home_id=?)', h.id);
        if (others) { db.run('UPDATE homes SET closed=1, rev=rev+1 WHERE id=?', h.id); for (const t of ['changes', 'lease_answers', 'co_invites']) db.run(`DELETE FROM ${t} WHERE home_id=?`, h.id); continue; }
        gone.push(...db.all('SELECT key FROM files WHERE home_id=?', h.id).map((f) => f.key));
        for (const t of ['events', 'praise']) db.run(`DELETE FROM ${t} WHERE item_id IN (SELECT id FROM items WHERE home_id=?)`, h.id);
        checks.wipe(h.id);
        for (const t of ['files', 'items', 'messages', 'rents', 'changes', 'invites', 'lease_answers', 'commitments', 'home_promises', 'home_places', 'co_invites', 'message_starts', 'co_renters', 'members']) db.run(`DELETE FROM ${t} WHERE home_id=?`, h.id);
        db.run('DELETE FROM homes WHERE id=?', h.id);
      }
      for (const t of ['sessions', 'resets', 'shares', 'change_votes']) db.run(`DELETE FROM ${t} WHERE user_id=?`, u.id);
      db.run("UPDATE users SET name='Former member', email=NULL, pass=NULL WHERE id=?", u.id);
      return gone;
    });
    await files.del(keys.filter((k) => !k.startsWith('sample:')));
    deleteCookie(c, COOKIE, cookie); return back(c, '/', 'Your account has been deleted.');
  });

  // ---- Profiles ----
  const ROLE = ':role{renter|landlord}';
  app.get('/profile', (c) => c.redirect('/account', 303));
  app.get(`/profile/${ROLE}`, (c) => {
    const u = c.get('user').id, role = c.req.param('role'), p = profiles.get(u, role); if (!p) return c.redirect(`/profile/${role}/edit`, 303);
    return show(c, `Your ${role} profile`, profilePages.mine({ role, card: profiles.card(u, role), hidden: p.hidden, reference: profiles.reference(u, role), references, origin: appUrl }), { role });
  });
  app.get(`/profile/${ROLE}/edit`, (c) => { const u = c.get('user'), role = c.req.param('role'); return show(c, `Your ${role} profile`, profilePages.form({ role, p: profiles.get(u.id, role), user: u, next: localPath(c.req.query('next')) }), { role }); });
  app.post(`/profile/${ROLE}`, async (c) => {
    const f = await form(c), role = c.req.param('role'), u = c.get('user').id; profiles.save(u, role, f);
    // Whoever is waiting for these details sees them appear.
    db.run("UPDATE enquiries SET rev=rev+1 WHERE stage='offered' AND (renter_id=? OR listing_id IN (SELECT id FROM listings WHERE user_id=?))", u, u);
    return back(c, localPath(f.next) || `/profile/${role}`, 'Profile saved.');
  });
  app.post(`/profile/${ROLE}/reference/:what{ask|show|hide|delete}`, (c) => {
    if (!references) return missing(c); const u = c.get('user').id, role = c.req.param('role'), what = c.req.param('what');
    if (what === 'ask') { limit(`askref:${u}`, 20, 864e5); profiles.askReference(u, role); } else if (what === 'delete') profiles.dropReference(u, role); else profiles.showReference(u, role, what === 'show');
    return back(c, `/profile/${role}`, { ask: 'Your link is ready.', show: 'It is on your profile.', hide: 'Hidden.', delete: 'Deleted.' }[what]);
  });

  // ---- Listings and enquiries ----
  const num = (c, k) => { const n = Number(c.req.param(k)); return Number.isSafeInteger(n) ? n : -1; };
  const me = (c) => c.get('user').id, isModerator = (c) => Boolean(moderator) && c.get('user').email.toLowerCase() === moderator.trim().toLowerCase();
  async function readPhotos(f, most) {
    const list = [f.photos ?? []].flat().filter((x) => x instanceof File && x.size);
    if (list.length > most) throw new UserError(`You can add up to ${most} more photos.`);
    return Promise.all(list.map(async (x) => cleanJpeg(Buffer.from(await x.arrayBuffer())) ?? (() => { throw new UserError('Please choose JPEG photos.'); })()));
  }
  const savePhotos = async (id, user, list) => { for (const p of list) { const key = randomUUID(); await files.put(key, p); listings.addPhoto(id, user, key); } };
  app.get('/listings', (c) => { const f = c.req.query(); return show(c, 'Places to rent', pages.browse(listings.browse(f), f, core.today()), { map: true }); });
  app.get('/listings/find-address', async (c) => {
    const { q = '', area = '', province } = c.req.query(); if (q.trim().length < 4) return c.json({ found: [] });
    try { limit(`find:${me(c)}`, 40, 36e5); } catch (e) { return c.json({ message: e.message }, 429); }
    try { return c.json({ found: await places.search(q.slice(0, 160), area.slice(0, 40), rulesFor(core.checkProvince(province)).name) }); } catch (e) { console.error('Address lookup failed', e.message); return c.json({}, 502); }
  });
  // Older links. Everything now sits on one page.
  app.get('/listings/yours', (c) => c.redirect('/homes', 303));
  app.get('/listings/new', (c) => show(c, 'List a place', pages.form({ today: core.today() }), { role: 'landlord', map: true }));
  app.post('/listings/new', async (c) => {
    limit(`list:${me(c)}`, 10, 864e5); const f = await form(c), photos = await readPhotos(f, 8), id = listings.publish(me(c), f);
    await savePhotos(id, me(c), photos); await listings.explore(places, id); return back(c, `/listings/${id}`, 'Your listing is live.');
  });
  app.get('/listings/photos/:photo', async (c) => {
    const p = listings.photo(num(c, 'photo')); if (!p || !listings.view(p.listing_id, me(c), isModerator(c))) return missing(c);
    if (p.key.startsWith('sample:')) return c.redirect(`/assets/samples/${p.key.split(':')[1]}.jpg?v=${assets.version}`);
    const body = await files.get(p.key); return body ? c.body(body, 200, { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=86400' }) : missing(c);
  });
  app.get('/listings/:id', (c) => {
    const l = listings.view(num(c, 'id'), me(c), isModerator(c)); if (!l) return missing(c);
    return show(c, l.title, pages.listing(l, { today: l.today, record: core.record(me(c), 'renter'), moderator: isModerator(c), profile: profiles.card(l.user_id, 'landlord'), hasProfile: Boolean(profiles.get(me(c), l.mine ? 'landlord' : 'renter')) }), { role: l.mine ? 'landlord' : 'renter', map: Boolean(l.spot) });
  });
  app.get('/listings/:id/edit', (c) => { const l = listings.view(num(c, 'id'), me(c)); return l?.mine ? show(c, 'Edit your listing', pages.form({ l, id: l.id, today: core.today() }), { role: 'landlord', map: true }) : missing(c); });
  app.post('/listings/:id/edit', async (c) => { listings.edit(num(c, 'id'), me(c), await form(c)); await listings.explore(places, num(c, 'id')); return back(c, `/listings/${num(c, 'id')}`, 'Saved.'); });
  app.post('/listings/:id/photos', async (c) => { const id = num(c, 'id'), list = await readPhotos(await form(c), listings.room(id, me(c))); if (!list.length) throw new UserError('Please choose a photo.'); await savePhotos(id, me(c), list); return back(c, `/listings/${id}`, 'Added.'); });
  app.post('/listings/:id/photos/:photo/delete', async (c) => { await files.del([listings.removePhoto(num(c, 'id'), me(c), num(c, 'photo'))].filter((k) => !k.startsWith('sample:'))); return back(c, `/listings/${num(c, 'id')}`, 'Removed.'); });
  app.post('/listings/:id/renew', (c) => { listings.renew(num(c, 'id'), me(c)); return back(c, `/listings/${num(c, 'id')}`, 'It will show for 45 more days.'); });
  app.post('/listings/:id/close', (c) => { listings.close(num(c, 'id'), me(c)); return back(c, '/homes', 'Taken down. Everyone who asked has been told.'); });
  app.post('/listings/:id/report', async (c) => {
    limit(`report:${me(c)}`, 10, 864e5); const id = num(c, 'id'), added = listings.report(id, me(c), await form(c));
    if (added && moderator) void mailer.send(moderator, 'A listing was reported', `Please take a look:\n\n${appUrl}/reports\n`); return back(c, `/listings/${id}`, 'Thank you. We\'ll take a look.');
  });
  const SAID = { accept: 'Viewing booked.', pick: 'Viewing booked.', offer: 'Times sent.', others: 'Times sent.', rent: 'Offer sent.', agree: 'Accepted. Next, sign the lease together.', confirm: "Confirmed. We've let them know.", retract: 'Offer taken back.', decline: "We've let them know.", withdraw: "We've let them know." };
  const WELCOME = 'You both confirmed. Welcome to your shared home.';
  /** Adds the other person's profile, and their contact details only while an accepted offer stands. */
  const withPeople = (e, u) => { const role = e.role === 'renter' ? 'landlord' : 'renter'; return { ...e, profile: profiles.card(e.other.id, role), contact: e.signing ? { theirs: profiles.details(e.other.id, role), ready: profiles.ready(u, e.role) } : null }; };
  app.post('/enquiries/:id/viewing/:answer{came|missed|right|wrong}', (c) => {
    const id = num(c, 'id'), answer = c.req.param('answer'); listings.answerViewing(id, me(c), answer);
    if (answer === 'missed') nudge(c, id, 'Did you make it to the viewing?', "said you didn't come to the viewing. If that isn't right, please say so within 7 days.");
    return back(c, `/enquiries/${id}`, { came: 'Thank you. Noted.', missed: "Thank you. We'll ask if they agree.", right: 'Thank you for being straightforward.', wrong: "Noted. It won't count." }[answer]);
  });
  /** Tells the other person in an enquiry. */
  function nudge(c, id, subject, line) { const e = listings.enquiry(id, me(c), false), to = db.get('SELECT name, email FROM users WHERE id=?', e.other.id); void mailer.send(to.email, `${subject}: ${e.listing.title}`, `Hi ${to.name},\n\n${views.first(c.get('user').name)} ${line}\n\n${appUrl}/enquiries/${id}\n`); }
  app.post('/listings/:id/ask', async (c) => { limit(`ask:${me(c)}`, 20, 864e5); const f = await form(c), id = listings.ask(num(c, 'id'), me(c), { ...f, slots: slots(f) }); nudge(c, id, 'Someone would like to see your place', 'asked about it and suggested times. Please answer within 3 days.'); return back(c, `/enquiries/${id}`, 'Sent.'); });
  app.get('/enquiries/:id/version', (c) => { const e = listings.enquiry(num(c, 'id'), me(c), false); return e ? c.json({ rev: e.rev }) : missing(c); });
  app.get('/enquiries/:id', (c) => { const e = listings.enquiry(num(c, 'id'), me(c)); if (e?.stage === 'joined' && e.fresh && !(e.role === 'landlord' && e.opening?.stage === 'asked')) return back(c, `/h/${e.home_id}`, WELCOME); return e ? show(c, e.listing.title, pages.enquiry(withPeople(e, me(c)), e.listing.today), { role: e.role, poll: { url: `/enquiries/${e.id}/version`, rev: e.rev } }) : missing(c); });
  app.post('/enquiries/:id/messages', async (c) => {
    limit(`msg:${me(c)}`, 60, 6e5); const id = num(c, 'id'); listings.message(id, me(c), (await form(c)).body);
    if (db.run('INSERT OR IGNORE INTO mail_log(ref,at) VALUES(?,?)', `emsg:${id}:${me(c)}:${Math.floor(now() / 36e5)}`, now()).changes) nudge(c, id, 'New message', 'sent you a message.');
    return c.redirect(`/enquiries/${id}`, 303);
  });
  // ---- An opening for a roommate, shown only once the renter and the landlord both agree ----
  const write = (id, subject, line, path) => { const to = db.get('SELECT name, email FROM users WHERE id=?', id); if (to?.email) void mailer.send(to.email, subject, `Hi ${to.name},\n\n${line}\n\n${appUrl}${path}\n`); }, myName = (c) => views.first(c.get('user').name);
  app.post('/enquiries/:id/opening', async (c) => { limit(`opening:${me(c)}`, 20, 864e5); const id = num(c, 'id'), to = openings.propose(id, me(c), await form(c)); write(to, 'Can your listing show a roommate opening?', `${myName(c)} is looking for a roommate and would like your listing to show it for a while. Take a look at how long, then say yes or no.`, `/enquiries/${id}`); return back(c, `/enquiries/${id}`, 'Sent. It shows once they agree.'); });
  app.post('/enquiries/:id/opening/:answer{yes|no|close}', async (c) => {
    const id = num(c, 'id'), a = c.req.param('answer'), to = a === 'close' ? openings.close(id, me(c)) : openings.answer(id, me(c), a === 'yes', (await form(c)).seq);
    write(to, 'Your roommate opening', { yes: `${myName(c)} agreed. The listing now shows the opening for a roommate.`, no: `${myName(c)} would rather not show the opening on the listing. You can talk about it, then ask again.`, close: `${myName(c)} closed the roommate opening, so the listing no longer shows it. The agreement on the place hasn't changed.` }[a], `/enquiries/${id}`);
    return back(c, `/enquiries/${id}`, { yes: 'The listing now shows the opening.', no: "Okay. It won't be shown.", close: 'The opening is closed.' }[a]);
  });
  app.post('/listings/:id/roommate', async (c) => { limit(`ask:${me(c)}`, 20, 864e5); const r = openings.ask(num(c, 'id'), me(c), await form(c)); write(r.to, 'Someone asked about your roommate opening', `${myName(c)} would like to know more.`, `/roommates/${r.id}`); return back(c, `/roommates/${r.id}`, 'Sent.'); });
  app.get('/roommates/:id/version', (c) => { const a = openings.talk(num(c, 'id'), me(c), false); return a ? c.json({ rev: a.rev }) : missing(c); });
  app.get('/roommates/:id', (c) => { const a = openings.talk(num(c, 'id'), me(c)); return a ? show(c, `You and ${a.name}`, openingPages.talk(a, rulesFor(listings.provinceOf(a.o.listing_id)).zone), { role: 'renter', poll: { url: `/roommates/${a.id}/version`, rev: a.rev } }) : missing(c); });
  app.post('/roommates/:id/messages', async (c) => {
    limit(`msg:${me(c)}`, 60, 6e5); const id = num(c, 'id'), to = openings.message(id, me(c), (await form(c)).body);
    if (db.run('INSERT OR IGNORE INTO mail_log(ref,at) VALUES(?,?)', `rmsg:${id}:${me(c)}:${Math.floor(now() / 36e5)}`, now()).changes) write(to, 'New message', `${myName(c)} sent you a message about sharing a home.`, `/roommates/${id}`);
    return c.redirect(`/roommates/${id}`, 303);
  });
  app.post('/roommates/:id/report', async (c) => {
    limit(`report:${me(c)}`, 10, 864e5); openings.report(num(c, 'id'), me(c), await form(c));
    if (moderator) void mailer.send(moderator, 'A roommate conversation was reported', `Please take a look:\n\n${appUrl}/reports\n`); return back(c, `/roommates/${num(c, 'id')}`, "Thank you. We'll take a look. This conversation has ended.");
  });
  app.post('/roommates/:id/:answer{yes|no|end}', (c) => {
    const id = num(c, 'id'), a = c.req.param('answer'), to = a === 'end' ? openings.end(id, me(c)) : openings.reply(id, me(c), a === 'yes');
    write(to, 'About sharing a home', { yes: `${myName(c)} would like to live together.`, no: `${myName(c)} said it won't work out this time.`, end: `${myName(c)} ended the conversation.` }[a], `/roommates/${id}`); return back(c, `/roommates/${id}`, a === 'yes' ? 'The opening is closed, and everyone else has been told.' : 'They have been told.');
  });
  app.post('/reports/roommates/:ask/:by/:answer{keep|remove}', (c) => { if (!isModerator(c)) return missing(c); openings.review(num(c, 'ask'), num(c, 'by'), c.req.param('answer') === 'remove'); return back(c, '/reports', 'Done.'); });
  app.post('/enquiries/:id/:step', async (c) => {
    const f = await form(c), id = num(c, 'id'), e = listings.act(id, me(c), c.req.param('step'), { ...f, slots: slots(f) });
    const step = c.req.param('step'), [subject, line] = e.stage === 'joined' ? ['Your shared home is ready', "confirmed too, so it's rented. Open your shared home."] : step === 'confirm' ? ["Confirm it's rented", "confirmed it's rented. Confirm too, and your shared home opens for you both."]
      : step === 'agree' ? ['Your offer was accepted', 'accepted your offer. Sign the lease together, then both confirm it here.'] : step === 'rent' ? ["You've been offered a place", 'offered you this place. Take a look at the terms.'] : ['Update', "replied. Open Good Terms to see what's next."];
    if (e.stage === 'joined') profiles.keep(e.home_id);
    nudge(c, id, subject, line);
    return e.stage === 'joined' ? back(c, `/h/${e.home_id}`, WELCOME) : back(c, `/enquiries/${id}`, SAID[step] ?? 'Sent.');
  });
  app.get('/reports', (c) => (isModerator(c) ? show(c, 'Moderator', pages.moderator(listings.reports(), listings.sampleCount(), openingPages.reports(openings.reports()))) : missing(c)));
  app.post('/samples/:what{add|remove}', async (c) => {
    if (!isModerator(c)) return missing(c); const add = c.req.param('what') === 'add';
    if (add) { listings.addSamples(me(c)); void listings.explore(places); } else await files.del(listings.removeSamples().filter((k) => !k.startsWith('sample:')));
    return back(c, add ? '/listings' : '/reports', add ? 'Sample listings added.' : 'Sample listings removed.');
  });
  app.post('/reports/:id/:answer{keep|remove}', (c) => { if (!isModerator(c)) return missing(c); listings.review(num(c, 'id'), c.req.param('answer') === 'keep'); return back(c, '/reports', 'Done.'); });

  // ---- One home. Every route below has already checked that the person belongs to it. ----
  const home = new Hono();
  home.use(async (c, next) => {
    const id = Number(c.req.param('home')), v = Number.isSafeInteger(id) ? core.view(id, c.get('user').id) : null;
    if (!v) return missing(c);
    core.sweep(id); c.set('v', core.view(id, c.get('user').id)); await next();
  });
  const frame = (c, tab, title, body) => {
    const v = c.get('v'), id = v.home.id, me = v.me.user_id, { rev } = core.view(id, me).home;
    return show(c, title, views.homeFrame({ v, tab, unread: tab === '/messages' ? 0 : core.unread(id, me), waiting: core.waiting(id, me), invite: core.inviteFor(id), origin: appUrl }, body), { role: v.me.role, poll: { url: `/h/${id}/version`, rev } });
  };
  const ids = (c) => [c.get('v').home.id, c.get('user').id];
  // A roommate who isn't on the lease has no part in the rent, the lease or the record.
  for (const p of ['/lease', '/lease/*', '/rent/*', '/record', '/record/*', '/check', '/check/*', '/changes', '/changes/*', '/place', '/claims', '/invite']) home.use(p, async (c, next) => { if (!c.get('v').me.lease) return missing(c); await next(); });
  home.get('/version', (c) => c.json({ rev: c.get('v').home.rev }));
  home.get('/', (c) => { const v = c.get('v'), id = v.home.id; const both = checksOf(c); return frame(c, '', v.home.label, views.html`${checkPages.card(v, both, core.dayAt(id))}${views.homeTab({ v, items: core.items(id), today: core.dayAt(id), change: v.me.lease ? core.change(id) : null, leaseWaiting: core.leaseWaiting(id, v.me.user_id), claims: core.record(v.me.user_id, v.me.role, id).open.filter((x) => x.status === 'claimed') })}${profiles.homeDetails(v).map((p) => profilePages.contact(p.name, p.list))}${together.people({ find: openings.forHome(id, me(c)), v, invites: core.coInvites(id, v.me.user_id), change: v.me.lease ? core.change(id) : null, origin: appUrl })}`); });
  home.get('/messages', (c) => frame(c, '/messages', 'Messages', views.messagesTab({ v: c.get('v'), list: core.messages(...ids(c)), late: Boolean(db.get('SELECT 1 FROM message_starts WHERE home_id=? AND user_id=? AND after_id>0', ...ids(c))) })));
  const visible = (change, v) => (change?.data.add && !change.data.add.lease && v.me.role === 'landlord' ? null : change); // the renters decide on their own roommates
  home.get('/lease', (c) => { const v = c.get('v'), id = v.home.id; return frame(c, '/lease', 'Lease', views.leaseTab({ v, check: checkPages.summary(v, checksOf(c), Boolean(v.home.lease_end) && core.dayAt(id) >= addDays(v.home.lease_end, -60)), lease: core.lease(...ids(c)), rents: core.rentRows(id), change: visible(core.change(id), v), today: core.dayAt(id), files: db.all('SELECT f.*, u.name AS by_name FROM files f JOIN users u ON u.id=f.user_id WHERE home_id=? AND item_id IS NULL AND f.id NOT IN (SELECT file_id FROM check_photos) ORDER BY f.id DESC', id) })); });
  home.get('/record', (c) => { const v = c.get('v'), { me } = v, id = v.home.id, side = v.them.filter((p) => p.lease);
    return frame(c, '/record', 'Record', views.html`${views.recordTab({ v, mine: core.record(me.user_id, me.role, id), theirs: side.map((p) => ({ name: views.first(p.name), ...core.record(p.user_id, p.role, id) })), all: core.record(me.user_id, me.role), shares: core.shares(me.user_id, me.role), origin: appUrl })}${profilePages.promises(v, profiles.promises(id, me), side.map((p) => ({ name: views.first(p.name), list: profiles.promises(id, p) })))}`); });

  async function saveFile(c, file, itemId) {
    const [id, user] = ids(c); core.member(id, user, { lease: !itemId });
    if (!(file instanceof File) || !file.size) throw new UserError('Please choose a file.');
    if (file.size > MAX_FILE) throw new UserError('Files can be up to 10 MB.');
    const body = Buffer.from(await file.arrayBuffer()), type = sniff(body);
    if (!type || (itemId && !type.startsWith('image/'))) throw new UserError(itemId ? 'Please choose a JPEG, PNG or WebP photo.' : 'Please choose a PDF, JPEG, PNG or WebP file.');
    if (itemId && !db.get('SELECT 1 FROM items WHERE id=? AND home_id=?', itemId, id)) throw new UserError('That request is not available.');
    if (db.get('SELECT count(*) n FROM files WHERE home_id=?', id).n >= MAX_FILES) throw new UserError(`A home can hold up to ${MAX_FILES} files.`);
    const key = randomUUID(), name = text(file.name.split(/[/\\]/).pop().slice(-120), 120, 'a file name');
    await files.put(key, body);
    db.run('INSERT INTO files(home_id,item_id,user_id,name,type,size,key,at) VALUES(?,?,?,?,?,?,?,?)', id, itemId || null, user, name, type, body.length, key, now()); core.touch(id);
  }
  home.get('/files/:file', async (c) => {
    const f = db.get('SELECT * FROM files WHERE id=? AND home_id=?', Number(c.req.param('file')), c.get('v').home.id); if (!f || (!f.item_id && !c.get('v').me.lease)) return missing(c);
    const body = await files.get(f.key); if (!body) return missing(c);
    return c.body(body, 200, { 'content-type': f.type, 'content-security-policy': "default-src 'none'; sandbox", 'cache-control': 'private, max-age=3600',
      'content-disposition': `${f.type === 'application/pdf' ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(f.name).replace(/['()*]/g, (x) => `%${x.charCodeAt(0).toString(16)}`)}` });
  });
  home.post('/files', async (c) => { const f = await form(c), item = Number(f.item) || null; await saveFile(c, f.file, item); return back(c, `/h/${ids(c)[0]}${item ? '' : '/lease'}`, 'Added.'); });

  home.post('/items', async (c) => {
    const f = await form(c), [id, user] = ids(c), photo = f.file instanceof File && f.file.size ? f.file : null;
    if (photo && !sniff(Buffer.from(await photo.slice(0, 16).arrayBuffer()))?.startsWith('image/')) throw new UserError('Please choose a JPEG, PNG or WebP photo.');
    const item = core.addItem(id, user, { ...f, slots: slots(f) }); if (photo) await saveFile(c, photo, item);
    const renter = c.get('v').me.role === 'renter';
    tell(id, user, renter ? `New repair request${f.urgent ? ' (urgent)' : ''}` : 'A visit to agree on', renter ? 'reported something at home. Please reply with times that work.' : 'would like to visit. Please pick a time that suits you.');
    return back(c, `/h/${id}`, c.get('v').other ? `Sent to ${views.join(c.get('v').them.map((p) => p.name))}.` : 'Saved. They\'ll see it once they join.');
  });
  home.post('/items/:item/praise', async (c) => { core.praise(...ids(c), Number(c.req.param('item')), (await form(c)).word); return back(c, `/h/${ids(c)[0]}`); });
  const DONE = { note: 'Note added.', offer: 'Times sent.', move: 'Times sent.', pick: "That time is set.", others: "We've asked for other times.", done: "Marked as done. They'll confirm it.", noaccess: "Noted. They'll be asked if they agree.", confirm: 'Thank you. This is finished.', notyet: "Thank you. We've let them know.", withdraw: 'Cancelled.' };
  home.post('/items/:item/:action', async (c) => {
    const f = await form(c), [id, user] = ids(c), action = c.req.param('action'), before = c.get('v').me.role;
    const it = core.act(id, user, Number(c.req.param('item')), action, { ...f, slots: slots(f) });
    if (action !== 'note' && turnRole(it) !== before && turnRole(it)) tell(id, user, `Your turn: ${it.title}`, 'updated this, and it\'s now with you.');
    return back(c, `/h/${id}`, DONE[action] ?? 'Sent.');
  });
  home.post('/claims', async (c) => { const [id, user] = ids(c); core.claimVisit(id, user, (await form(c)).day); tell(id, user, 'Please take a look at your record', 'reported something that needs your view. It only counts if you agree.'); return back(c, `/h/${id}`, 'Sent. It counts only if they agree.'); });
  home.post('/messages', async (c) => {
    const [id, user] = ids(c); limit(`msg:${user}`, 60, 6e5); core.addMessage(id, user, (await form(c)).body);
    const hour = Math.floor(now() / 36e5); // at most one email an hour
    tell(id, user, 'You have a new message', 'sent a message to your home.', '/messages', core.peopleIn(id).filter((p) => p.user_id !== user && db.run('INSERT OR IGNORE INTO mail_log(ref,at) VALUES(?,?)', `msg:${id}:${p.user_id}:${hour}`, now()).changes));
    return c.redirect(`/h/${id}/messages#compose`, 303);
  });
  home.post('/place', async (c) => { core.choosePlace(...ids(c), (await form(c)).province); return back(c, `/h/${ids(c)[0]}`, 'Saved. Dates and visit times now follow the rules there.'); });
  home.post('/lease', async (c) => { const [id, user] = ids(c), a = (await form(c)).answer; core.answerLease(id, user, a); if (a) tell(id, user, 'Lease check-in', core.lease(id, user).both ? 'answered, so everyone on the lease can now see the replies.' : 'answered the lease check-in. Replies stay private until everyone on the lease has answered.', '/lease', core.peopleIn(id).filter((p) => p.lease)); return c.redirect(`/h/${id}/lease`, 303); });
  home.post('/lease/clear', (c) => { core.clearLease(...ids(c)); return c.redirect(`/h/${ids(c)[0]}/lease`, 303); });
  home.post('/rent/:period', async (c) => { const [id, user] = ids(c); core.setRent(id, user, c.req.param('period'), (await form(c)).day); tell(id, user, 'A rent date to check', 'entered the day rent was paid. Please check that you agree.', '/lease'); return back(c, `/h/${id}/lease`, 'Saved. It counts once they agree.'); });
  home.post('/rent/:period/agree', async (c) => { core.agreeRent(...ids(c), c.req.param('period'), (await form(c)).day); return back(c, `/h/${ids(c)[0]}/lease`, 'You both agree.'); });
  home.post('/changes', async (c) => { const [id, user] = ids(c); const f = await form(c); core.propose(id, user, f);
    const waiting = core.change(id)?.missing ?? []; if (waiting.length) tell(id, user, 'A change to agree on', 'suggested a change to your home.', '', waiting);
    return back(c, `/h/${id}${f.add ? '#people' : '/lease'}`, waiting.length ? `Sent. Nothing changes until ${waiting.length > 1 ? 'everyone agrees' : 'they agree'}.` : f.add ? 'Ready. Send them the link below.' : 'Saved.'); });
  home.post('/changes/:change/:answer{yes|no}', (c) => {
    const [id, user] = ids(c), yes = c.req.param('answer') === 'yes', was = core.change(id), done = core.answerChange(id, user, c.req.param('change'), yes);
    if (done && was.data.add) tell(id, user, 'You can send the link now', `agreed to add ${was.data.add.name}. The link is on your home's page, under "People in this home".`, '', core.peopleIn(id).filter((p) => p.user_id === was.by_id));
    return back(c, `/h/${id}`, !yes ? 'Nothing was changed.' : done ? 'Agreed and updated.' : "Thanks. It takes effect once everyone has agreed.");
  });
  // ---- Move-in and move-out checks ----
  const checksOf = (c) => (c.get('v').me.lease ? { in: checks.look(...ids(c), 'in'), out: checks.look(...ids(c), 'out') } : {});
  const KIND = '/check/:kind{in|out}', kindOf = (c) => c.req.param('kind'), nameOf = (kind) => KINDS[kind].toLowerCase(), checkPath = (c, kind, room) => `/h/${ids(c)[0]}/check/${kind}${room ? `#${checkPages.slug(room)}` : ''}`;
  /** Tells the others on the lease. With a list of ids, only those people. */
  const tellCheck = (c, kind, subject, line, who) => tell(...ids(c), subject, line, `/check/${kind}`, core.peopleIn(ids(c)[0]).filter((p) => p.lease && (!who || who.includes(p.user_id))));
  const again = (c, kind, had) => had.length && tellCheck(c, kind, `The ${nameOf(kind)} has changed`, 'changed it after you answered. Please take another look.', had);
  home.get('/check', (c) => c.redirect(checkPath(c, 'in')));
  home.get(KIND, (c) => { const v = c.get('v'), kind = kindOf(c); return frame(c, '/lease', KINDS[kind], checkPages.page({ v, kind, ...checksOf(c), today: core.dayAt(v.home.id) })); });
  home.post(KIND, async (c) => { const kind = kindOf(c), r = checks.start(...ids(c), kind, (await form(c)).day);
    if (r.fresh) tellCheck(c, kind, `A ${nameOf(kind)} to do together`, `started a ${nameOf(kind)}. You can both add what you see in each room.`); again(c, kind, r.had); return back(c, checkPath(c, kind), r.fresh ? 'Started. Add what you see, room by room.' : 'Saved.'); });
  home.post(`${KIND}/rooms`, async (c) => {
    const kind = kindOf(c), f = await form(c), list = [f.photos ?? []].flat().filter((x) => x instanceof File && x.size), id = ids(c)[0], photos = [];
    if (list.length > PHOTOS) throw new UserError(`You can add up to ${PHOTOS} photos at a time.`);
    if (list.length && db.get('SELECT count(*) n FROM files WHERE home_id=?', id).n + list.length > MAX_FILES) throw new UserError(`A home can hold up to ${MAX_FILES} files.`);
    const ready = await Promise.all(list.map(async (x) => { const body = cleanJpeg(Buffer.from(await x.arrayBuffer())); if (!body) throw new UserError('Please choose JPEG photos.'); return body; }));
    try {
      for (const body of ready) { const key = randomUUID(); photos.push({ key, name: `${f.room} photo`.slice(0, 60), type: 'image/jpeg', size: body.length }); await files.put(key, body); }
      const r = checks.add(...ids(c), kind, f, photos); again(c, kind, r.had); return back(c, checkPath(c, kind, r.room), 'Added.');
    } catch (e) { await files.del(photos.map((p) => p.key)); throw e; }
  });
  home.post('/check/notes/:entry/delete', async (c) => { const r = checks.remove(...ids(c), Number(c.req.param('entry'))); await files.del(r.keys); return back(c, checkPath(c, r.kind, r.room), 'Removed.'); });
  home.post(`${KIND}/:answer{agree|differ}`, async (c) => {
    const kind = kindOf(c), agree = c.req.param('answer') === 'agree', r = checks.answer(...ids(c), kind, { ...(await form(c)), agree }), name = nameOf(kind);
    if (r.done) tellCheck(c, kind, `You all agree on the ${name}`, `agreed too, so the ${name} is finished. Everyone on the lease can see it at any time.`);
    else if (!agree) tellCheck(c, kind, `The ${name}`, 'sees something differently. Take a look at what they wrote.');
    else tellCheck(c, kind, `Does the ${name} look right?`, 'says it looks right. Please see if you agree.', r.missing.map((p) => p.user_id));
    return back(c, checkPath(c, kind), r.done ? 'You all agree. This check is now locked.' : 'Saved.');
  });
  // ---- Renting together ----
  home.post('/coming/:id/:what{renew|drop}', (c) => { const [id, user] = ids(c), renew = c.req.param('what') === 'renew'; core[renew ? 'renewCoInvite' : 'dropCoInvite'](id, user, Number(c.req.param('id'))); return back(c, `/h/${id}#people`, renew ? 'New link ready. The old one no longer works.' : 'Cancelled.'); });
  home.post('/people/:id/remove', (c) => { const [id, user] = ids(c); core.removeRoommate(id, user, Number(c.req.param('id'))); return back(c, `/h/${id}#people`, 'They no longer see this home.'); });
  home.post('/leave', (c) => { const [id, user] = ids(c), others = core.peopleIn(id), { name } = c.get('user'); core.leave(id, user);
    for (const p of others) if (p.user_id !== user && p.email) void mailer.send(p.email, 'Someone left your shared home', `Hi ${p.name},\n\n${name} left your shared home on Good Terms. This is not a legal notice, and the lease itself hasn't changed.\n\n${appUrl}/h/${id}\n`);
    return back(c, '/homes', 'You have left that home. Your own record stays with you.'); });
  home.post('/invite', (c) => { core.newInvite(...ids(c)); return back(c, `/h/${ids(c)[0]}`, 'New link ready. The old one no longer works.'); });
  home.post('/record/:entry/:action', async (c) => { const a = c.req.param('action'); core.answerCommitment(...ids(c), Number(c.req.param('entry')), a, (await form(c)).reason); return back(c, `/h/${ids(c)[0]}${['accept', 'dispute'].includes(a) ? '' : '/record'}`, 'Saved.'); });
  app.route('/h/:home', home);

  const recordPage = (c, id) => (core.view(Number(id), c.get('user').id) ? `/h/${Number(id)}/record` : '/homes');
  app.post('/share/:role{renter|landlord}', async (c) => { const f = await form(c), shown = [f.show ?? []].flat(), role = c.req.param('role');
    core.share(c.get('user').id, role, ['rent', 'reply', 'access', 'repair', 'visit'].filter((k) => !shown.includes(k))); return back(c, recordPage(c, f.home), 'Your link is ready.'); });
  app.post('/share/:id/stop', async (c) => { core.stopShare(c.get('user').id, Number(c.req.param('id'))); return back(c, recordPage(c, (await form(c)).home), 'Sharing stopped. That link no longer works.'); });
  return { app, core };
}
