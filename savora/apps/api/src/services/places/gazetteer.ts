/**
 * Small bundled gazetteer for offline/demo city search. When a Google Places key
 * is configured, live autocomplete is used instead. Coordinates are approximate
 * city centres; time zones are IANA identifiers.
 */
export interface GazetteerCity {
  id: string;
  name: string;
  region: string;
  country: string;
  countryCode: string;
  lat: number;
  lng: number;
  timeZone: string;
  alt?: string[];
  /** Demo provider only: how many fictional venues to generate */
  demoSize?: number;
  /** Adjacent places the person may choose to include (never added silently) */
  neighbours?: string[];
  southern?: boolean;
}

import { foldPlace, searchWorld, toGazetteer, worldCityById } from './worldCities';

type Row = [string, string, string, string, string, number, number, string, string[]?, number?, string[]?];

const ROWS: Row[] = [
  ['mc-monaco', 'Monaco', 'Monaco', 'Monaco', 'MC', 43.7384, 7.4246, 'Europe/Monaco', ['Monte Carlo', 'Monte-Carlo', 'Principauté de Monaco'], 15, ['fr-beausoleil', 'fr-cap-dail']],
  ['fr-beausoleil', 'Beausoleil', 'Alpes-Maritimes', 'France', 'FR', 43.7425, 7.4231, 'Europe/Paris', [], 5, ['mc-monaco']],
  ['fr-cap-dail', "Cap-d'Ail", 'Alpes-Maritimes', 'France', 'FR', 43.7213, 7.4045, 'Europe/Paris', ['Cap d Ail', 'Cap dAil'], 4, ['mc-monaco']],
  ['fr-nice', 'Nice', 'Alpes-Maritimes', 'France', 'FR', 43.7102, 7.262, 'Europe/Paris', ['Nizza'], 22],
  ['fr-menton', 'Menton', 'Alpes-Maritimes', 'France', 'FR', 43.7747, 7.4975, 'Europe/Paris', [], 10],
  ['fr-paris', 'Paris', 'Île-de-France', 'France', 'FR', 48.8566, 2.3522, 'Europe/Paris', ['Parigi', 'París'], 24],
  ['us-paris-tx', 'Paris', 'Texas', 'United States', 'US', 33.6609, -95.5555, 'America/Chicago', [], 6],
  ['fr-lyon', 'Lyon', 'Auvergne-Rhône-Alpes', 'France', 'FR', 45.764, 4.8357, 'Europe/Paris', ['Lione'], 22],
  ['fr-marseille', 'Marseille', "Provence-Alpes-Côte d'Azur", 'France', 'FR', 43.2965, 5.3698, 'Europe/Paris', ['Marsiglia', 'Marseilles'], 20],
  ['gb-london', 'London', 'England', 'United Kingdom', 'GB', 51.5072, -0.1276, 'Europe/London', ['Londres', 'Londra'], 24],
  ['ca-london-on', 'London', 'Ontario', 'Canada', 'CA', 42.9849, -81.2453, 'America/Toronto', [], 8],
  ['gb-edinburgh', 'Edinburgh', 'Scotland', 'United Kingdom', 'GB', 55.9533, -3.1883, 'Europe/London', [], 18],
  ['gb-manchester', 'Manchester', 'England', 'United Kingdom', 'GB', 53.4808, -2.2426, 'Europe/London', [], 18],
  ['gb-birmingham', 'Birmingham', 'England', 'United Kingdom', 'GB', 52.4862, -1.8904, 'Europe/London', [], 18],
  ['us-birmingham-al', 'Birmingham', 'Alabama', 'United States', 'US', 33.5186, -86.8104, 'America/Chicago', [], 10],
  ['gb-cambridge', 'Cambridge', 'England', 'United Kingdom', 'GB', 52.2053, 0.1218, 'Europe/London', [], 12],
  ['us-cambridge-ma', 'Cambridge', 'Massachusetts', 'United States', 'US', 42.3736, -71.1097, 'America/New_York', [], 12],
  ['ie-dublin', 'Dublin', 'Leinster', 'Ireland', 'IE', 53.3498, -6.2603, 'Europe/Dublin', ['Baile Átha Cliath'], 20],
  ['it-rome', 'Rome', 'Lazio', 'Italy', 'IT', 41.9028, 12.4964, 'Europe/Rome', ['Roma'], 24],
  ['it-milan', 'Milan', 'Lombardy', 'Italy', 'IT', 45.4642, 9.19, 'Europe/Rome', ['Milano'], 24],
  ['it-florence', 'Florence', 'Tuscany', 'Italy', 'IT', 43.7696, 11.2558, 'Europe/Rome', ['Firenze'], 20],
  ['it-naples', 'Naples', 'Campania', 'Italy', 'IT', 40.8518, 14.2681, 'Europe/Rome', ['Napoli'], 20],
  ['us-naples-fl', 'Naples', 'Florida', 'United States', 'US', 26.142, -81.7948, 'America/New_York', [], 10],
  ['it-venice', 'Venice', 'Veneto', 'Italy', 'IT', 45.4408, 12.3155, 'Europe/Rome', ['Venezia'], 18],
  ['it-turin', 'Turin', 'Piedmont', 'Italy', 'IT', 45.0703, 7.6869, 'Europe/Rome', ['Torino'], 18],
  ['it-genoa', 'Genoa', 'Liguria', 'Italy', 'IT', 44.4056, 8.9463, 'Europe/Rome', ['Genova', 'Gênes'], 16],
  ['it-sanremo', 'Sanremo', 'Liguria', 'Italy', 'IT', 43.8159, 7.7761, 'Europe/Rome', ['San Remo'], 10],
  ['it-bologna', 'Bologna', 'Emilia-Romagna', 'Italy', 'IT', 44.4949, 11.3426, 'Europe/Rome', [], 18],
  ['es-barcelona', 'Barcelona', 'Catalonia', 'Spain', 'ES', 41.3874, 2.1686, 'Europe/Madrid', ['Barcelone'], 24],
  ['es-madrid', 'Madrid', 'Community of Madrid', 'Spain', 'ES', 40.4168, -3.7038, 'Europe/Madrid', [], 24],
  ['es-san-sebastian', 'San Sebastián', 'Basque Country', 'Spain', 'ES', 43.3183, -1.9812, 'Europe/Madrid', ['Donostia', 'San Sebastian', 'Donostia-San Sebastián'], 18],
  ['es-seville', 'Seville', 'Andalusia', 'Spain', 'ES', 37.3891, -5.9845, 'Europe/Madrid', ['Sevilla'], 18],
  ['es-valencia', 'Valencia', 'Valencian Community', 'Spain', 'ES', 39.4699, -0.3763, 'Europe/Madrid', ['València'], 18],
  ['ve-valencia', 'Valencia', 'Carabobo', 'Venezuela', 'VE', 10.1579, -67.9972, 'America/Caracas', [], 8],
  ['es-cordoba', 'Córdoba', 'Andalusia', 'Spain', 'ES', 37.8882, -4.7794, 'Europe/Madrid', ['Cordoba', 'Cordova'], 12],
  ['ar-cordoba', 'Córdoba', 'Córdoba Province', 'Argentina', 'AR', -31.4201, -64.1888, 'America/Argentina/Cordoba', ['Cordoba'], 12],
  ['pt-lisbon', 'Lisbon', 'Lisbon', 'Portugal', 'PT', 38.7223, -9.1393, 'Europe/Lisbon', ['Lisboa', 'Lisbonne'], 22],
  ['pt-porto', 'Porto', 'Porto', 'Portugal', 'PT', 41.1579, -8.6291, 'Europe/Lisbon', ['Oporto'], 18],
  ['de-berlin', 'Berlin', 'Berlin', 'Germany', 'DE', 52.52, 13.405, 'Europe/Berlin', [], 24],
  ['de-munich', 'Munich', 'Bavaria', 'Germany', 'DE', 48.1351, 11.582, 'Europe/Berlin', ['München', 'Muenchen'], 20],
  ['de-hamburg', 'Hamburg', 'Hamburg', 'Germany', 'DE', 53.5511, 9.9937, 'Europe/Berlin', [], 20],
  ['at-vienna', 'Vienna', 'Vienna', 'Austria', 'AT', 48.2082, 16.3738, 'Europe/Vienna', ['Wien'], 20],
  ['ch-zurich', 'Zürich', 'Zürich', 'Switzerland', 'CH', 47.3769, 8.5417, 'Europe/Zurich', ['Zurich', 'Zuerich'], 18],
  ['ch-geneva', 'Geneva', 'Geneva', 'Switzerland', 'CH', 46.2044, 6.1432, 'Europe/Zurich', ['Genève', 'Genf'], 16],
  ['nl-amsterdam', 'Amsterdam', 'North Holland', 'Netherlands', 'NL', 52.3676, 4.9041, 'Europe/Amsterdam', [], 22],
  ['be-brussels', 'Brussels', 'Brussels', 'Belgium', 'BE', 50.8503, 4.3517, 'Europe/Brussels', ['Bruxelles', 'Brussel'], 20],
  ['dk-copenhagen', 'Copenhagen', 'Capital Region', 'Denmark', 'DK', 55.6761, 12.5683, 'Europe/Copenhagen', ['København', 'Kobenhavn'], 20],
  ['se-stockholm', 'Stockholm', 'Stockholm', 'Sweden', 'SE', 59.3293, 18.0686, 'Europe/Stockholm', [], 20],
  ['no-oslo', 'Oslo', 'Oslo', 'Norway', 'NO', 59.9139, 10.7522, 'Europe/Oslo', [], 18],
  ['fi-helsinki', 'Helsinki', 'Uusimaa', 'Finland', 'FI', 60.1699, 24.9384, 'Europe/Helsinki', ['Helsingfors'], 16],
  ['gr-athens', 'Athens', 'Attica', 'Greece', 'GR', 37.9838, 23.7275, 'Europe/Athens', ['Athína', 'Athina'], 20],
  ['tr-istanbul', 'Istanbul', 'Istanbul', 'Türkiye', 'TR', 41.0082, 28.9784, 'Europe/Istanbul', ['İstanbul'], 24],
  ['ma-marrakesh', 'Marrakesh', 'Marrakesh-Safi', 'Morocco', 'MA', 31.6295, -7.9811, 'Africa/Casablanca', ['Marrakech'], 16],
  ['lb-beirut', 'Beirut', 'Beirut', 'Lebanon', 'LB', 33.8938, 35.5018, 'Asia/Beirut', ['Beyrouth'], 16],
  ['ae-dubai', 'Dubai', 'Dubai', 'United Arab Emirates', 'AE', 25.2048, 55.2708, 'Asia/Dubai', [], 22],
  ['in-mumbai', 'Mumbai', 'Maharashtra', 'India', 'IN', 19.076, 72.8777, 'Asia/Kolkata', ['Bombay'], 22],
  ['in-delhi', 'New Delhi', 'Delhi', 'India', 'IN', 28.6139, 77.209, 'Asia/Kolkata', ['Delhi'], 22],
  ['th-bangkok', 'Bangkok', 'Bangkok', 'Thailand', 'TH', 13.7563, 100.5018, 'Asia/Bangkok', ['Krung Thep'], 22],
  ['sg-singapore', 'Singapore', 'Singapore', 'Singapore', 'SG', 1.3521, 103.8198, 'Asia/Singapore', [], 22],
  ['hk-hong-kong', 'Hong Kong', 'Hong Kong', 'Hong Kong', 'HK', 22.3193, 114.1694, 'Asia/Hong_Kong', [], 22],
  ['jp-tokyo', 'Tokyo', 'Tokyo', 'Japan', 'JP', 35.6762, 139.6503, 'Asia/Tokyo', ['東京', 'Tōkyō'], 24],
  ['jp-kyoto', 'Kyoto', 'Kyoto', 'Japan', 'JP', 35.0116, 135.7681, 'Asia/Tokyo', ['京都', 'Kyōto'], 18],
  ['jp-osaka', 'Osaka', 'Osaka', 'Japan', 'JP', 34.6937, 135.5023, 'Asia/Tokyo', ['大阪', 'Ōsaka'], 20],
  ['kr-seoul', 'Seoul', 'Seoul', 'South Korea', 'KR', 37.5665, 126.978, 'Asia/Seoul', ['서울'], 22],
  ['tw-taipei', 'Taipei', 'Taipei', 'Taiwan', 'TW', 25.033, 121.5654, 'Asia/Taipei', [], 20],
  ['vn-hanoi', 'Hanoi', 'Hanoi', 'Vietnam', 'VN', 21.0278, 105.8342, 'Asia/Ho_Chi_Minh', ['Hà Nội', 'Ha Noi'], 18],
  ['vn-hcmc', 'Ho Chi Minh City', 'Ho Chi Minh City', 'Vietnam', 'VN', 10.8231, 106.6297, 'Asia/Ho_Chi_Minh', ['Saigon', 'Sài Gòn'], 20],
  ['au-sydney', 'Sydney', 'New South Wales', 'Australia', 'AU', -33.8688, 151.2093, 'Australia/Sydney', [], 22],
  ['au-melbourne', 'Melbourne', 'Victoria', 'Australia', 'AU', -37.8136, 144.9631, 'Australia/Melbourne', [], 22],
  ['nz-auckland', 'Auckland', 'Auckland', 'New Zealand', 'NZ', -36.8485, 174.7633, 'Pacific/Auckland', [], 16],
  ['us-new-york', 'New York', 'New York', 'United States', 'US', 40.7128, -74.006, 'America/New_York', ['NYC', 'New York City'], 24],
  ['us-los-angeles', 'Los Angeles', 'California', 'United States', 'US', 34.0522, -118.2437, 'America/Los_Angeles', ['LA'], 24],
  ['us-san-francisco', 'San Francisco', 'California', 'United States', 'US', 37.7749, -122.4194, 'America/Los_Angeles', ['SF'], 22],
  ['us-chicago', 'Chicago', 'Illinois', 'United States', 'US', 41.8781, -87.6298, 'America/Chicago', [], 22],
  ['us-new-orleans', 'New Orleans', 'Louisiana', 'United States', 'US', 29.9511, -90.0715, 'America/Chicago', ['NOLA'], 18],
  ['mx-mexico-city', 'Mexico City', 'Mexico City', 'Mexico', 'MX', 19.4326, -99.1332, 'America/Mexico_City', ['Ciudad de México', 'CDMX'], 24],
  ['mx-oaxaca', 'Oaxaca', 'Oaxaca', 'Mexico', 'MX', 17.0732, -96.7266, 'America/Mexico_City', ['Oaxaca de Juárez'], 14],
  ['pe-lima', 'Lima', 'Lima', 'Peru', 'PE', -12.0464, -77.0428, 'America/Lima', [], 20],
  ['ar-buenos-aires', 'Buenos Aires', 'Buenos Aires', 'Argentina', 'AR', -34.6037, -58.3816, 'America/Argentina/Buenos_Aires', [], 22],
  ['br-sao-paulo', 'São Paulo', 'São Paulo', 'Brazil', 'BR', -23.5505, -46.6333, 'America/Sao_Paulo', ['Sao Paulo'], 22],
  ['ca-montreal', 'Montréal', 'Quebec', 'Canada', 'CA', 45.5019, -73.5674, 'America/Toronto', ['Montreal'], 20],
  ['ca-toronto', 'Toronto', 'Ontario', 'Canada', 'CA', 43.6532, -79.3832, 'America/Toronto', [], 22],
  ['za-cape-town', 'Cape Town', 'Western Cape', 'South Africa', 'ZA', -33.9249, 18.4241, 'Africa/Johannesburg', ['Kaapstad'], 18],
];

export const GAZETTEER: GazetteerCity[] = ROWS.map(([id, name, region, country, countryCode, lat, lng, timeZone, alt, demoSize, neighbours]) => ({
  id, name, region, country, countryCode, lat, lng, timeZone, alt: alt ?? [], demoSize: demoSize ?? 12, neighbours: neighbours ?? [], southern: lat < 0,
}));

/** Accent- and case-insensitive key ("St" reads as Saint). */
export const fold = foldPlace;

/**
 * Curated cities first (they carry aliases and neighbour offers such as
 * Monaco → Beausoleil / Cap-d'Ail), then any other real town with 1,000+
 * inhabitants from the bundled world list. "Barcelona, Spain" narrows by country.
 */
export function searchGazetteer(q: string, limit = 8): GazetteerCity[] {
  const [namePart, ...rest] = q.split(',');
  const f = fold(namePart);
  const hint = fold(rest.join(' '));
  if (!f) return [];
  const hintOk = (c: GazetteerCity) => !hint || fold(c.country).startsWith(hint) || fold(c.region).startsWith(hint) || c.countryCode.toLowerCase() === hint;
  const scored: { c: GazetteerCity; s: number }[] = [];
  for (const c of GAZETTEER) {
    const names = [c.name, ...(c.alt ?? [])].map(fold);
    let s = -1;
    for (const n of names) {
      if (n === f) s = Math.max(s, 3);
      else if (n.startsWith(f)) s = Math.max(s, 2);
      else if (n.split(' ').some((w) => w.startsWith(f))) s = Math.max(s, 1);
    }
    if (s >= 0 && hintOk(c)) scored.push({ c, s });
  }
  const curated = scored.sort((a, b) => b.s - a.s || (b.c.demoSize ?? 0) - (a.c.demoSize ?? 0) || a.c.name.localeCompare(b.c.name)).map((x) => x.c);
  const out = curated.slice(0, limit);
  if (out.length >= limit || f.length < 2) return out;
  // Skip world entries that are the same town as a curated one.
  const near = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => Math.abs(a.lat - b.lat) < 0.35 && Math.abs(a.lng - b.lng) < 0.45;
  for (const w of searchWorld(f, hint, limit * 3)) {
    if (out.length >= limit) break;
    if (GAZETTEER.some((c) => c.countryCode === w.countryCode && near(c, w) && (fold(c.name) === w.key || (c.alt ?? []).some((a) => fold(a) === w.key)))) continue;
    out.push(toGazetteer(w));
  }
  return out;
}

export const gazetteerById = (id: string): GazetteerCity | undefined => GAZETTEER.find((c) => c.id === id) ?? worldCityById(id);
