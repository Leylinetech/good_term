// Maps and location. Loaded only on pages that have a map. Everything still works without it.
const LIB = '/assets/maplibre-6.23.1/', dark = matchMedia('(prefers-color-scheme: dark)').matches, MARK = dark ? '#ff9d83' : '#b9472f';
const NOTE = { away: "We couldn't get your location. Check that your browser allows it.", none: "We couldn't find that address. Check the number and city, or place the pin yourself.", down: "Address lookup isn't answering right now. You can place the pin yourself, or list without a map." };
let lib;
async function draw(el, o, view) {
  lib ??= import(`${LIB}maplibre-gl.mjs`).then((m) => { m.setWorkerUrl(`${LIB}maplibre-gl-worker.mjs`); return m; });
  try {
    const m = await lib, map = new m.Map({ container: el, style: `https://tiles.openfreemap.org/styles/${dark ? 'dark' : 'positron'}`, cooperativeGestures: true, dragRotate: false, pitchWithRotate: false, touchPitch: false, maxZoom: 17, attributionControl: { compact: true }, ...view });
    map.touchZoomRotate.disableRotation(); map.addControl(new m.NavigationControl({ showCompass: false }), 'top-right'); el.map = map; return { m, map };
  } catch { el.classList.add('nomap'); el.textContent = "The map couldn't load."; return null; }
}
/** The edge of a circle, as points on the map. */
const ring = ({ lat, lng, radius }) => Array.from({ length: 65 }, (_, i) => { const a = (i / 32) * Math.PI, k = radius / 111320; return [lng + (k * Math.cos(a)) / Math.cos((lat * Math.PI) / 180), lat + k * Math.sin(a)]; });
const around = (points) => [[Math.min(...points.map((p) => p[0])), Math.min(...points.map((p) => p[1]))], [Math.max(...points.map((p) => p[0])), Math.max(...points.map((p) => p[1]))]];

async function area(el) {
  const { spot, exact } = JSON.parse(el.dataset.area), edge = ring(spot);
  const d = await draw(el, spot, { bounds: around(edge), fitBoundsOptions: { padding: 28 } }); if (!d) return;
  if (exact) new d.m.Marker({ color: MARK }).setLngLat(exact).addTo(d.map);
  else d.map.on('load', () => { d.map.addSource('area', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [edge] } } }); d.map.addLayer({ id: 'area', type: 'fill', source: 'area', paint: { 'fill-color': MARK, 'fill-opacity': 0.22 } }); d.map.addLayer({ id: 'edge', type: 'line', source: 'area', paint: { 'line-color': MARK, 'line-width': 2.5 } }); });
}
async function pins(el) {
  const list = JSON.parse(el.dataset.pins), bounds = (l) => around(l.map((p) => [p.lng, p.lat]));
  const d = await draw(el, null, { bounds: bounds(list), fitBoundsOptions: { padding: 56, maxZoom: 13 } }); if (!d) return;
  const link = (p, text) => { const a = document.createElement('a'); a.href = `/listings/${p.id}`; a.textContent = text; return a; };
  let shown = [];
  /** Prices that would overlap at this zoom become one button. Pressing it zooms in, or lists places in the same area. */
  function layout() {
    shown.forEach((m) => m.remove()); const groups = [];
    for (const p of list) { const at = d.map.project([p.lng, p.lat]), g = groups.find((x) => Math.abs(x.at.x - at.x) < 74 && Math.abs(x.at.y - at.y) < 40); if (g) g.all.push(p); else groups.push({ at, all: [p] }); }
    shown = groups.map(({ all }) => {
      const [p] = all, together = all.every((x) => x.lat === p.lat && x.lng === p.lng); let mark;
      if (all.length === 1) { mark = link(p, p.rent); mark.setAttribute('aria-label', `${p.title}, ${p.rent} a month`); } else { mark = document.createElement('button'); mark.type = 'button'; mark.textContent = `${all.length} places`; }
      mark.className = 'price'; const pin = new d.m.Marker({ element: mark }).setLngLat(together ? p : new d.m.LngLatBounds(...bounds(all)).getCenter());
      if (all.length > 1 && together) { const box = document.createElement('div'); box.className = 'same'; box.append(...all.map((x) => link(x, `${x.rent}, ${x.title}`))); pin.setPopup(new d.m.Popup({ offset: 20 }).setDOMContent(box)); }
      else if (all.length > 1) mark.addEventListener('click', () => d.map.fitBounds(bounds(all), { padding: 70, maxZoom: 15 }));
      return pin.addTo(d.map);
    });
  }
  layout(); d.map.on('zoomend', layout);
}
const where = (sharp) => new Promise((ok, no) => navigator.geolocation.getCurrentPosition((p) => ok(p.coords), no, { enableHighAccuracy: sharp, timeout: 12000, maximumAge: 60000 }));
/** Runs a button's job once at a time, and says what went wrong. */
const job = (b, say, busy, fn) => b.addEventListener('click', async () => {
  const label = b.textContent; b.disabled = true; b.textContent = busy; say.textContent = '';
  try { await fn(); } catch { say.textContent = NOTE.away; } b.disabled = false; b.textContent = label;
});

for (const el of document.querySelectorAll('[data-area]')) new IntersectionObserver((seen, o) => { if (seen.some((s) => s.isIntersecting)) { o.disconnect(); area(el); } }, { rootMargin: '200px' }).observe(el);
for (const b of document.querySelectorAll('[data-showmap]')) { b.hidden = false; b.addEventListener('click', () => { const el = document.querySelector('[data-pins]'); el.hidden = !el.hidden; b.textContent = el.hidden ? 'Show map' : 'Hide map'; b.setAttribute('aria-expanded', String(!el.hidden)); if (!el.hidden && !el.map) pins(el); }); }
for (const b of document.querySelectorAll('[data-nearme]')) if (navigator.geolocation) {
  b.hidden = false; const say = document.querySelector('[data-nearsay]');
  // Rounded to about a kilometre before it leaves this device.
  job(b, say, 'Finding you', async () => { const p = await where(false), q = new URLSearchParams(new FormData(b.form)); q.set('near', `${p.latitude.toFixed(2)},${p.longitude.toFixed(2)}`); q.delete('area'); q.delete('province'); location.href = `/listings?${q}`; });
}

const box = document.querySelector('[data-place]');
if (box) {
  const f = (n) => box.querySelector(`[name=${n}]`), found = box.querySelector('[data-found]'), say = box.querySelector('[data-say]'), el = box.querySelector('[data-pin]'), pinned = box.querySelector('[data-pinned]');
  const bare = (s) => s.trim().toLowerCase().replace(/^(?:(?:unit|apt\.?|apartment|suite)\s*#?|#)\s*\w+\s*[,\s-]\s*/i, '').replace(/^\w+\s*-\s*(?=\d+\s+\S)/, ''); // the same rule as withoutUnit in src/places.js
  let pin, chosen = bare(f('address').value);
  const set = (p) => { f('lat').value = p.lat.toFixed(6); f('lng').value = p.lng.toFixed(6); f('lat').dispatchEvent(new Event('input', { bubbles: true })); };
  async function place(p, zoom = 16) {
    set(p); el.hidden = false; pinned.hidden = false;
    if (!pin) { const d = await draw(el, null, { center: p, zoom }); if (!d) return; pin = new d.m.Marker({ draggable: true, color: MARK }).setLngLat(p).addTo(d.map); pin.on('dragend', () => set(pin.getLngLat())); d.map.on('click', (e) => { pin.setLngLat(e.lngLat); set(e.lngLat); }); }
    pin.setLngLat(p); el.map.jumpTo({ center: p, zoom });
  }
  const clear = () => { f('lat').value = f('lng').value = ''; el.hidden = pinned.hidden = true; };
  const pick = (r) => {
    const typed = f('address').value.trim(), unit = typed.slice(0, typed.length - bare(typed).length);
    f('address').value = `${unit}${r.exact ? r.address : typed.slice(unit.length)}`; if (r.area && !f('area').value) f('area').value = r.area;
    chosen = bare(f('address').value); found.replaceChildren(); say.textContent = r.exact ? '' : 'That is the street, not the exact spot. Please move the pin to the right place.'; place({ lat: r.lat, lng: r.lng }, r.exact ? 16 : 14);
  };
  box.querySelector('[data-tools]').hidden = false;
  f('address').addEventListener('input', () => { if (f('lat').value && bare(f('address').value) !== chosen) { clear(); say.textContent = 'The address changed, so please find it again.'; } });
  box.querySelector('[data-remove]').addEventListener('click', () => { clear(); say.textContent = "This place won't be on the map."; });
  job(box.querySelector('[data-find]'), say, 'Looking', async () => {
    found.replaceChildren(); if (!f('province').reportValidity() || !f('address').reportValidity()) return;
    try {
      const r = await fetch(`/listings/find-address?${new URLSearchParams({ q: f('address').value, area: f('area').value, province: f('province').value })}`), d = await r.json();
      if (!r.ok) { say.textContent = d.message ?? NOTE.down; return; }
      if (!d.found.length) { say.textContent = NOTE.none; return; }
      say.textContent = d.found[0].exact ? 'Is it one of these?' : "We couldn't find that number. Pick the street, then move the pin.";
      found.append(...d.found.map((x) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = [x.address, x.area].filter(Boolean).join(', '); b.addEventListener('click', () => pick(x)); return b; }));
    } catch { say.textContent = NOTE.down; }
  });
  const here = box.querySelector('[data-here]'), self = box.querySelector('[data-self]');
  if (navigator.geolocation) job(here, say, 'Finding you', async () => { const p = await where(true); chosen = bare(f('address').value); found.replaceChildren(); await place({ lat: p.latitude, lng: p.longitude }); }); else here.hidden = true;
  self.addEventListener('click', () => { chosen = bare(f('address').value); say.textContent = 'Tap the map to put the pin on your place.'; place({ lat: Number(self.dataset.lat), lng: Number(self.dataset.lng) }, 3); });
  if (f('lat').value) place({ lat: Number(f('lat').value), lng: Number(f('lng').value) });
}
