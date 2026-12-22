import { fmtLong } from './dates.js';
import { LENGTHS, MANAGES, PRIVATE, PROMISES, QUESTIONS, REPLIES, STAY } from './profiles.js';
import { button, field, first, html, plural, post } from './views.js';

const other = { renter: 'landlord', landlord: 'renter' };
const options = (list, chosen) => html`<option value="">Choose</option>${list.map((x) => html`<option${x === chosen ? html` selected` : ''}>${x}</option>`)}`;
const dl = (rows) => html`<dl>${rows.filter(([, v]) => v).map(([k, v]) => html`<dt>${k}</dt><dd class="pre">${v}</dd>`)}</dl>`;
const manages = { [MANAGES[0]]: 'Looks after it personally', [MANAGES[1]]: 'Has a property manager who helps' };

export function soFar(s, role) {
  const a = s.answers, v = s.viewings;
  return html`${a.total ? html`<p>${role === 'landlord' ? `Answered ${a.kept} of ${a.total} ${a.total === 1 ? 'enquiry' : 'enquiries'} on time.` : `Answered on time ${a.kept} of ${plural(a.total, 'time')}.`}</p>` : ''}${v.total ? html`<p>Came to ${v.kept} of ${plural(v.total, 'viewing')}.</p>` : ''}${a.total || v.total ? '' : html`<p>New here, so there's nothing to show yet.</p>`}`;
}
const replies = (r, role) => dl([['Rented for', r.answers.length], ...QUESTIONS[role].map(([k, q]) => [q, REPLIES[r.answers[k]]])]);
const referenceBlock = (r, role, who) => html`<div><h3>Reference</h3><p class="small">A past ${other[role]} answered through a private link ${who} sent. We don't check who it was.</p>${replies(r, role)}</div>`;
/** A profile as the other person sees it while deciding. */
export const card = (p) => html`<div class="kept">${p.role === 'renter' ? dl([['Moving', p.move_in && `Around ${fmtLong(p.move_in)}`], ['Staying', p.stay], ['Budget', p.budget && `Up to $${p.budget.toLocaleString('en-CA')} a month`]]) : dl([['Rents out', p.homes && plural(p.homes, 'home')], ['Landlord since', p.since], ['Day to day', manages[p.manages]]])}
${p.about ? html`<p class="pre">${p.about}</p>` : ''}${p.choose ? html`<div><h3>How ${p.name} chooses</h3><p class="pre">${p.choose}</p></div>` : ''}
${p.promises.length ? html`<div><h3>${p.name} promises to</h3><ul class="plain">${p.promises.map((t) => html`<li>${t}</li>`)}</ul></div>` : ''}
${p.soFar ? html`<div><h3>So far on Good Terms</h3>${soFar(p.soFar, p.role)}</div>` : ''}${p.reference ? referenceBlock(p.reference, p.role, p.name) : ''}
<p class="small">${p.name} wrote this profile. Good Terms doesn't check it.</p></div>`;

export const index = (have) => html`<section class="panel narrow"><h1>Your profiles</h1><p>Show enough for people to decide, and keep the rest private until you agree.</p>${['renter', 'landlord'].map((r) => html`<div class="item"><h2>As a ${r}</h2><p>${r === 'renter' ? 'Only landlords you contact can see it.' : 'People see it on your listings.'}</p><p><a class="btn${have[r] ? '' : ' go'}" href="/profile/${r}${have[r] ? '' : '/edit'}">${have[r] ? 'See yours' : `Create your ${r} profile`}</a></p></div>`)}</section>`;

const rows = (labels, h) => dl(Object.entries(labels).map(([k, label]) => [label, h[k] || 'Not added']));
export function mine({ card: p, hidden, role, reference, references, origin }) {
  const at = `/profile/${role}`;
  return html`<section class="panel narrow"><h1>Your ${role} profile</h1><p><a class="btn go" href="${at}/edit">Edit</a></p>
<div class="item"><h2>${role === 'renter' ? 'What landlords you contact see' : 'What people see on your listings'}</h2>${card(p)}</div>
<div class="item"><h2>Private until an offer is accepted</h2><p class="small">Then you both see these, so you can write the lease. They're hidden again if either of you steps back.</p>${rows(PRIVATE[role].agreed, hidden)}</div>
<div class="item"><h2>Private until you share a home</h2><p class="small">Hidden again when the home is closed.</p>${rows(PRIVATE[role].home, hidden)}</div>
${references ? html`<div class="item"><h2>Reference</h2>${!reference || reference.expired ? html`<p>Ask one past ${other[role]} a few yes-or-no questions. You see the answers first and decide whether to show them.</p>${button(`${at}/reference/ask`, 'Create a private link', 'go')}`
    : !reference.answers ? html`<p>Send this link to a past ${other[role]}. It works once and lasts 30 days.</p><div class="copy"><input readonly aria-label="Reference link" value="${origin}/reference/${reference.token}"><button type="button" data-copy>Copy link</button></div>${button(`${at}/reference/delete`, 'Cancel the link')}`
      : html`<p>${reference.shown ? 'This is on your profile.' : 'Only you can see this for now.'}</p>${reference.shown ? '' : replies(reference, role)}<div class="acts">${reference.shown ? button(`${at}/reference/hide`, 'Hide it') : button(`${at}/reference/show`, 'Show it on my profile', 'go')}${button(`${at}/reference/delete`, 'Delete it', 'quiet', {}, 'Delete this reference? You can ask for a new one.')}</div>`}</div>` : ''}
<p><a href="/profile">Your other profile</a></p></section>`;
}

export function form({ role, p, user, next }) {
  const s = p?.shown ?? { promises: [], so_far: 1 }, h = p?.hidden ?? { legal: user.name, email: user.email }, renter = role === 'renter';
  const line = (k, label, more = '', hint = 'Optional') => field(label, html`<input name="${k}" maxlength="200" autocomplete="off" value="${h[k]}"${more}>`, hint);
  return html`<section class="panel narrow"><h1>Your ${role} profile</h1><p>Everything here is optional.</p>${post(`/profile/${role}`, html`<input type="hidden" name="next" value="${next}">
<h2>${renter ? 'Landlords you contact see this' : 'Everyone sees this on your listings'}</h2>
${renter ? html`<div class="two">${field('Hoping to move around', html`<input type="date" name="move_in" value="${s.move_in}">`)}${field('How long you hope to stay', html`<select name="stay">${options(STAY, s.stay)}</select>`)}</div>${field('Most you want to pay a month', html`<input name="budget" inputmode="numeric" value="${s.budget}" placeholder="2400">`, 'Leave this out if you would rather not say. It can affect what you are offered.')}`
    : html`<div class="two">${field('Homes you rent out', html`<input name="homes" type="number" min="1" inputmode="numeric" value="${s.homes}">`)}${field('Landlord since', html`<input name="since" type="number" min="1940" inputmode="numeric" value="${s.since}" placeholder="2019">`)}</div>${field('Who looks after it', html`<select name="manages">${options(MANAGES, s.manages)}</select>`)}`}
${field('About you', html`<textarea name="about" rows="3" maxlength="300">${s.about}</textarea>`, renter ? 'What kind of home suits you? You never need to mention family, age, origin, religion, disability or where your money comes from.' : 'How do you like to work with a renter?')}
${renter ? '' : field('How you choose a renter', html`<textarea name="choose" rows="2" maxlength="300" placeholder="The first person who has seen the place and wants it.">${s.choose}</textarea>`, "Ontario's Human Rights Code protects people from being turned away for things like family, age, origin or receiving assistance.")}
<fieldset><legend>I promise to</legend>${PROMISES[role].map(([k, t]) => html`<label class="check"><input type="checkbox" name="promises" value="${k}"${s.promises.includes(k) ? html` checked` : ''}>${t}</label>`)}</fieldset><p class="small">When you share a home, your promises come along. The first three are counted there as kept or missed.</p>
<label class="check"><input type="checkbox" name="so_far" value="1"${s.so_far ? html` checked` : ''}>Show how I've done so far</label><p class="small">How often you answered on time and came to viewings. Leave it off and nothing is said about it.</p>
<h2>Private until an offer is accepted</h2><p class="small">Then you both see these, so you can write the lease.</p>
${line('legal', 'Full legal name', '', 'As it should appear on the lease')}<div class="two">${line('phone', 'Phone', html` type="tel"`, '')}${line('email', 'Email', html` type="email"`, '')}</div>
${renter ? line('adults', 'Other adults on the lease', '', 'Names only') : line('notices', 'Your address for notices', '', 'The lease needs one')}
<h2>Private until you share a home</h2><p class="small">People you already share a home with can see everything in both private parts.</p>
${renter ? line('emergency', 'Emergency contact', '', 'Name and phone number. Ask them first.') : html`${field('Who to call for urgent repairs', html`<textarea name="urgent" rows="2" maxlength="300">${h.urgent}</textarea>`)}${field('How to pay rent', html`<textarea name="pay" rows="2" maxlength="300">${h.pay}</textarea>`, 'Such as an e-transfer address. Leave out passwords and card numbers.')}`}
<button class="go">Save profile</button>`)}</section>`;
}

/** On the page for asking about a place, or adding one. */
export const nudge = (role, have, next, who) => (role === 'renter' ? have ? html`<p class="small">${who} will see <a href="/profile/renter">your renter profile</a> with this. Contact details stay private.</p>` : html`<p class="note"><a href="/profile/renter/edit?next=${encodeURIComponent(next)}">Add a renter profile</a> to help ${who} decide. Contact details stay private until you both agree.</p>`
  : have ? '' : html`<p class="note"><a href="/profile/landlord/edit?next=${encodeURIComponent(next)}">Add a landlord profile</a> so people know who they'd be renting from. Contact details stay private until you both agree.</p>`);
/** The other person's details, once an offer is accepted. */
export const lease = ({ theirs, ready }, who, role, next) => html`<div><h3>${who}'s details for the lease</h3>${theirs.length ? dl(theirs) : html`<p>${who} hasn't added any yet.</p>`}<p class="small">${ready ? html`${who} can see yours too.` : html`<a href="/profile/${role}/edit?next=${encodeURIComponent(next)}">Add your details</a> so ${who} can see them too.`} These are hidden again if either of you steps back.</p></div>`;
/** In the shared home. */
export const contact = (v, theirs) => (v.other && !v.home.closed && theirs.length ? html`<details><summary>${first(v.other.name)}'s contact details</summary>${dl(theirs)}</details>` : '');
export function promises(v, my, theirs) {
  const list = (title, l) => (l.length ? html`<div><h3>${title}</h3><ul class="plain">${l.map((p) => html`<li>${p.label}${p.counted ? html`<br><span class="small">${p.total ? `${p.kept} of ${p.total} kept so far` : 'Nothing to count yet'}</span>` : ''}</li>`)}</ul></div>` : '');
  return my.length || theirs.length ? html`<div class="item"><h2>What you promised each other</h2>${list('You', my)}${v.other ? list(first(v.other.name), theirs) : ''}</div>` : '';
}

export const askReference = (r, token) => { const who = first(r.name); return html`<section class="panel narrow"><h1>${who} asked you for a reference</h1><p>You rented ${r.role === 'renter' ? 'a home to' : 'a home from'} ${who}. Please answer only from your own experience. ${who} sees your answers and decides whether to show them. We don't ask for your name.</p>
${post(`/reference/${token}`, html`${field('How long did the renting last?', html`<select name="length" required>${options(LENGTHS)}</select>`)}${QUESTIONS[r.role].map(([k, q]) => html`<fieldset><legend>${q}</legend>${Object.entries({ ...REPLIES, skip: "I'd rather not say" }).map(([v, t]) => html`<label class="check"><input type="radio" name="${k}" value="${v}" required>${t}</label>`)}</fieldset>`)}<button class="go">Send my answers</button>`)}</section>`; };
export const thanks = html`<section class="panel narrow"><h1>Thank you</h1><p>Your answers have been sent. You don't need to do anything else.</p></section>`;
