/**
 * Offline world city list for the demo provider's city search.
 *
 * Source: the `all-the-cities` package (GeoNames, every place with at least
 * 1,000 inhabitants, data under CC BY 4.0, https://www.geonames.org). Time zone
 * and region come from the nearest entry of `city-timezones` in the same
 * country. These are real towns; only the venues the demo provider generates
 * for them are fictional (and labelled "Demo").
 *
 * Loaded lazily on the first search (about 150 ms, ~60 MB).
 */
import type { GazetteerCity } from './gazetteer';

interface RawCity {
  cityId: number;
  name: string;
  altName: string;
  country: string;
  population: number;
  loc: { coordinates: [number, number] };
}
interface TzCity { city: string; lat: number; lng: number; iso2: string; province: string; timezone: string }

export interface WorldCity {
  id: string;
  name: string;
  key: string;
  altKeys: string[];
  countryCode: string;
  population: number;
  lat: number;
  lng: number;
}

let world: WorldCity[] | null = null;
let byId: Map<string, WorldCity> | null = null;
let tzByCountry: Map<string, TzCity[]> | null = null;

const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
export const countryName = (code: string): string => {
  try {
    return regionNames.of(code) ?? code;
  } catch {
    return code;
  }
};

/** Accent/case-insensitive, punctuation as spaces, "St"/"Ste" read as Saint/Sainte. */
export const foldPlace = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[’'`.]/g, '')
    .replace(/[^a-z0-9\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]+/g, ' ')
    .replace(/\b(st)\b/g, 'saint')
    .replace(/\b(ste)\b/g, 'sainte')
    .replace(/\s+/g, ' ')
    .trim();

function load(): WorldCity[] {
  if (world) return world;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const raw: RawCity[] = require('all-the-cities');
  world = raw.map((c) => ({
    id: `gn-${c.cityId}`,
    name: c.name,
    key: foldPlace(c.name),
    altKeys: c.altName ? c.altName.split(',').map(foldPlace).filter(Boolean) : [],
    countryCode: c.country,
    population: c.population,
    lat: c.loc.coordinates[1],
    lng: c.loc.coordinates[0],
  }));
  byId = new Map(world.map((c) => [c.id, c]));
  return world;
}

function tzIndex(): Map<string, TzCity[]> {
  if (tzByCountry) return tzByCountry;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { cityMapping } = require('city-timezones') as { cityMapping: TzCity[] };
  tzByCountry = new Map();
  for (const t of cityMapping) {
    const list = tzByCountry.get(t.iso2) ?? [];
    list.push(t);
    tzByCountry.set(t.iso2, list);
  }
  return tzByCountry;
}

/** Nearest listed city in the same country, with its rough distance in km. */
function nearestTz(c: WorldCity): { t: TzCity; km: number } | null {
  const list = tzIndex().get(c.countryCode);
  if (!list?.length) return null;
  let best: TzCity | null = null;
  let bestD = Infinity;
  const k = Math.cos((c.lat * Math.PI) / 180);
  for (const t of list) {
    const d = (t.lat - c.lat) ** 2 + ((t.lng - c.lng) * k) ** 2;
    if (d < bestD) {
      bestD = d;
      best = t;
    }
  }
  return best ? { t: best, km: Math.sqrt(bestD) * 111 } : null;
}

export function toGazetteer(c: WorldCity): GazetteerCity {
  const n = nearestTz(c);
  const country = countryName(c.countryCode);
  // Only name a region when the reference city is close enough to be sure of it.
  const region = n && n.km <= 60 && n.t.province ? n.t.province : country;
  return {
    id: c.id,
    name: c.name,
    region,
    country,
    countryCode: c.countryCode,
    lat: c.lat,
    lng: c.lng,
    timeZone: n?.t.timezone ?? 'UTC',
    alt: [],
    // Demo provider only: bigger towns get more fictional venues.
    demoSize: Math.max(4, Math.min(24, Math.round(Math.log10(Math.max(c.population, 1000)) * 5 - 11))),
    neighbours: [],
    southern: c.lat < 0,
  };
}

export function worldCityById(id: string): GazetteerCity | undefined {
  if (!id.startsWith('gn-')) return undefined;
  load();
  const c = byId!.get(id);
  return c ? toGazetteer(c) : undefined;
}

/**
 * Prefix search. `hint` (text after a comma, e.g. "Spain" in "Barcelona, Spain")
 * narrows by country name or code.
 */
export function searchWorld(nameKey: string, hint: string, limit: number): WorldCity[] {
  if (nameKey.length < 2) return [];
  const out: { c: WorldCity; s: number }[] = [];
  for (const c of load()) {
    let s = -1;
    if (c.key === nameKey) s = 3;
    else if (c.key.startsWith(nameKey)) s = 2;
    else if (c.altKeys.some((a) => a === nameKey)) s = 2;
    else if (nameKey.length >= 3 && c.key.includes(` ${nameKey}`)) s = 1;
    if (s < 0) continue;
    if (hint) {
      const cn = foldPlace(countryName(c.countryCode));
      if (!(cn.startsWith(hint) || c.countryCode.toLowerCase() === hint)) continue;
    }
    out.push({ c, s });
  }
  return out
    .sort((a, b) => b.s - a.s || b.c.population - a.c.population)
    .slice(0, limit)
    .map((x) => x.c);
}
