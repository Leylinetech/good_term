// Small helpers. Everything essential works without this file.
document.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.confirm && !confirm(b.dataset.confirm)) e.preventDefault();
  if (b.dataset.fill) { const t = document.getElementById(b.dataset.fill); t.value = b.dataset.text; t.focus(); }
  if ('print' in b.dataset) print();
  if ('copy' in b.dataset) {
    const input = b.parentElement.querySelector('input');
    try { await navigator.clipboard.writeText(input.value); b.textContent = 'Copied'; } catch { input.select(); }
  }
});
for (const l of document.querySelectorAll('[data-reveal]')) {
  l.hidden = false;
  l.querySelector('input').addEventListener('change', (e) => { l.closest('form').querySelector('[name=password]').type = e.target.checked ? 'text' : 'password'; });
}
// Shrinks photos before sending, and turns them into JPEGs.
document.addEventListener('change', async (e) => {
  const input = e.target; if (!input.matches?.('[data-shrink]') || !input.files.length) return;
  const b = input.form.querySelector('button:not([type=button])'), label = b.textContent, most = Number(input.dataset.shrink), done = new DataTransfer();
  b.disabled = true; b.textContent = 'Preparing photos';
  try {
    for (const f of [...input.files].slice(0, most)) {
      const img = await createImageBitmap(f), k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); img.close();
      done.items.add(new File([await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.8))], 'photo.jpg', { type: 'image/jpeg' }));
    }
    input.files = done.files; input.setCustomValidity('');
  } catch { input.value = ''; input.setCustomValidity("One of those photos couldn't be read. Please choose others."); input.reportValidity(); input.setCustomValidity(''); }
  b.disabled = false; b.textContent = label;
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
