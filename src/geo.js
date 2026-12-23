// Where places are, how much of that anyone may see, and what is close by.
const rad = Math.PI / 180, DEGREE = 111320; // metres in one degree of latitude
export const inCanada = ({ lat, lng }) => lat >= 41.6 && lat <= 84 && lng >= -141.1 && lng <= -52.5;
export const metres = (a, b) => Math.hypot((b.lng - a.lng) * Math.cos((a.lat + b.lat) / 2 * rad), b.lat - a.lat) * DEGREE;

/** The part of a location everyone may see: the middle of a fixed square on the map, and a circle that covers the whole square.
    Every address in the square gives the same answer, so the address can't be worked out from it. `wide` is for quiet areas with few homes. */
export function rough(spot, wide) {
  const side = wide ? 5000 : 500, dy = side / DEGREE, lat = (Math.floor(spot.lat / dy) + 0.5) * dy, dx = dy / Math.cos(lat * rad);
  return { lat: Number(lat.toFixed(5)), lng: Number(((Math.floor(spot.lng / dx) + 0.5) * dx).toFixed(5)), radius: side * 0.75 };
}

/** Everyday places in the living score. Never add who lives nearby, crime, or how good the schools are: that steers people by group. */
export const EVERYDAY = {
  food: ['Groceries', ['supermarket', 'greengrocer', 'marketplace']],
  transit: ['Bus, streetcar or train', ['bus_stop', 'bus_station', 'tram_stop', 'subway_entrance', 'subway', 'train_station_entrance', 'station', 'halt', 'ferry_terminal']],
  pharmacy: ['Pharmacy', ['pharmacy']],
  health: ['Doctor or clinic', ['doctors', 'clinic', 'hospital']],
  park: ['Park or playground', ['park', 'playground']],
  library: ['Library or community centre', ['library', 'community_centre']],
  eating: ['Café or restaurant', ['cafe', 'restaurant', 'fast_food', 'bakery']],
  money: ['Bank or post office', ['bank', 'post_office']],
};
const KIND = Object.fromEntries(Object.entries(EVERYDAY).flatMap(([k, [, list]]) => list.map((s) => [s, k])));
export const kindOf = (p) => (Object.hasOwn(KIND, p.subclass ?? '') ? KIND[p.subclass] : null);

export const WALK = 15, REACH = 1200, BUSY = 10;
/** Streets bend, so a walk is about 1.3 times the straight line, at 80 metres a minute. Rounded up to 5 minutes. */
export const walk = (m) => Math.max(5, Math.ceil((m * 1.3) / 80 / 5) * 5);
/** The closest of each everyday place, and whether the area is busy enough for a small circle. */
export function everyday(found, from) {
  const near = found.map((p) => ({ ...p, m: metres(from, p) })).filter((p) => p.m <= REACH).sort((a, b) => a.m - b.m);
  const closest = Object.keys(EVERYDAY).map((kind) => { const p = near.find((x) => x.kind === kind); return { kind, name: p?.name ?? '', minutes: p ? walk(p.m) : null }; });
  return { busy: near.length >= BUSY, closest };
}
/** Only these are shown by name. The rest would be odd or too telling, such as a place of worship. */
export const NAMED = ['food', 'pharmacy', 'park'];
export const score = (closest) => ({ kept: closest.filter((c) => c.minutes && c.minutes <= WALK).length, total: closest.length });
