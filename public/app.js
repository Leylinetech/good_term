// Small helpers. Everything essential works without this file.
document.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.confirm && !confirm(b.dataset.confirm)) e.preventDefault();
  if (b.dataset.fill) { const t = document.getElementById(b.dataset.fill); t.value = b.dataset.text; t.focus(); }
  if ('copy' in b.dataset) {
    const input = b.parentElement.querySelector('input');
    try { await navigator.clipboard.writeText(input.value); b.textContent = 'Copied'; } catch { input.select(); }
  }
});
let dirty = false;
document.addEventListener('input', () => { dirty = true; });
document.addEventListener('submit', (e) => {
  if (e.defaultPrevented) return;
  if (e.target.dataset.sent) { e.preventDefault(); return; }
  e.target.dataset.sent = '1'; setTimeout(() => delete e.target.dataset.sent, 4000);
});
addEventListener('pageshow', () => document.querySelectorAll('[data-sent]').forEach((f) => delete f.dataset.sent));
// Watch for the other person's changes. Never reload over something half-written.
const { poll, rev } = document.body.dataset;
if (poll) setInterval(async () => {
  if (document.hidden || document.querySelector('.fresh')) return;
  try {
    const r = await fetch(poll); if (!r.ok || (await r.json()).rev === Number(rev)) return;
    if (!dirty && !document.querySelector('.body details[open]')) { location.reload(); return; }
    const a = document.createElement('a'); a.className = 'flash fresh'; a.href = location.pathname; a.setAttribute('role', 'status'); a.textContent = 'Something changed. Tap to see the latest.';
    document.querySelector('main').prepend(a);
  } catch { /* offline; try again next time */ }
}, 10000);
