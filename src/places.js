// Asks outside services about addresses and what is nearby. Only the server asks, and it never says who wants to know.
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { REACH, kindOf } from './geo.js';

const FIND = 'https://geolocator.api.geo.ca/', MAP = 'https://tiles.openfreemap.org/planet', Z = 14;
export const withoutUnit = (s) => s.trim().replace(/^(?:(?:unit|apt\.?|apartment|suite)\s*#?|#)\s*[\w]+\s*[,\s-]\s*/i, '').replace(/^\w+\s*-\s*(?=\d+\s+\S)/, '');

/** Turns the government's answers into addresses in the right province, best first. */
export function addresses(rows, q, province) {
  const number = /^\d+\w?/.exec(q)?.[0].toLowerCase(), out = [];
  for (const r of rows) {
    if (typeof r?.name !== 'string' || !Number.isFinite(r.lat) || !Number.isFinite(r.lng) || (r.province && r.province !== province)) continue;
    const parts = r.name.split(', '); let address, area, exact = false;
    if (r.key === 'locate' && r.category === 'Street') { address = parts[0]; area = parts[1]?.replace(/^(City|Town|Municipality) Of /i, ''); exact = Boolean(number) && address.toLowerCase().startsWith(`${number} `); }
    else if (r.key === 'nominatim' && number) { const i = parts.findIndex((p) => p.toLowerCase() === number); if (i < 0 || !parts[i + 1]) continue; address = `${parts[i]} ${parts[i + 1]}`; area = parts[i + 2]; exact = true; }
    else continue;
    out.push({ address, area: (area ?? '').slice(0, 40), lat: r.lat, lng: r.lng, exact, sharp: r.key === 'nominatim' });
  }
  const kept = [], sure = out.some((r) => r.exact), close = (a, b) => a.address.toLowerCase() === b.address.toLowerCase() && Math.abs(a.lat - b.lat) + Math.abs(a.lng - b.lng) < 0.03;
  // An interpolated house number is a guess along the street, so a mapped building goes first.
  for (const r of out.filter((x) => x.exact || !sure).sort((a, b) => b.sharp - a.sharp)) if (!kept.some((k) => close(k, r))) kept.push(r);
  return kept.slice(0, 5).map(({ sharp, ...r }) => r);
}
const tileAt = ({ lat, lng }) => [(lng + 180) / 360, (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2].map((v) => Math.floor(v * 2 ** Z));

export function createPlaces(get = (...a) => fetch(...a)) {
  const load = async (url, as) => { const r = await get(url, { signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`); return r[as](); };
  return {
    async search(text, area, province) {
      const q = withoutUnit(text), rows = await load(`${FIND}?${new URLSearchParams({ q: [q, area, province].filter(Boolean).join(', '), lang: 'en', keys: 'locate,nominatim' })}`, 'json');
      return addresses(Array.isArray(rows) ? rows : [], q, province);
    },
    /** Everyday places around a point, read from the same open map people see. */
    async around({ lat, lng }) {
      const dy = REACH / 111320, dx = dy / Math.cos((lat * Math.PI) / 180), [x0, y0] = tileAt({ lat: lat + dy, lng: lng - dx }), [x1, y1] = tileAt({ lat: lat - dy, lng: lng + dx });
      const url = (await load(MAP, 'json')).tiles[0], jobs = [];
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) jobs.push(load(url.replace('{z}', Z).replace('{x}', x).replace('{y}', y), 'arrayBuffer').then((b) => read(b, x, y)));
      return (await Promise.all(jobs)).flat();
    },
  };
}
function read(body, x, y) {
  const layer = body.byteLength ? new VectorTile(new PbfReader(new Uint8Array(body))).layers.poi : null, out = [];
  for (let i = 0; i < (layer?.length ?? 0); i++) {
    const f = layer.feature(i), kind = kindOf(f.properties); if (!kind) continue;
    const { type, coordinates: [lng, lat] } = f.toGeoJSON(x, y, Z).geometry; if (type === 'Point') out.push({ kind, name: String(f.properties.name ?? '').slice(0, 60), lat, lng });
  }
  return out;
}
