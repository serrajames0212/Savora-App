/**
 * DEMO places provider — clearly fictional venues for exercising the place
 * flows without a live key. Every name starts with "Demo ·", every address says
 * it is not real, and the API marks every result isDemo=true. Demo results
 * must never be presented or counted as live verification.
 */
import { gazetteerById, searchGazetteer, type GazetteerCity } from './gazetteer';
import type { OpeningHours } from './hours';
import type { CityRef, CitySuggestion, MenuItem, PlacesProvider, ProviderPlace, SearchPage } from './types';

type HoursKey = 'dinner' | 'lunchdinner' | 'late' | 'lunch' | 'unknown';

const span = (days: number[], oh: number, om: number, ch: number, cm: number) =>
  days.map((d) => ({ open: { day: d, hour: oh, minute: om }, close: { day: ch < oh ? (d + 1) % 7 : d, hour: ch, minute: cm } }));

const HOURS: Record<HoursKey, OpeningHours | null> = {
  dinner: { periods: span([2, 3, 4, 5, 6, 0], 19, 0, 23, 0) },
  lunchdinner: { periods: [...span([1, 2, 3, 4, 5, 6], 12, 0, 14, 30), ...span([1, 2, 3, 4, 5, 6], 19, 0, 22, 30)] },
  late: { periods: span([0, 1, 2, 3, 4, 5, 6], 18, 0, 1, 0) },
  lunch: { periods: span([0, 1, 2, 3, 4, 5, 6], 11, 30, 15, 0) },
  unknown: null,
};

const m = (name: string, flavor: Record<string, number>, textures: string[], techniques: string[], ingredients: string[] | null, complete: boolean, description = ''): MenuItem => ({
  name, description, ingredients, allergenInfoComplete: complete, flavor, textures, techniques,
});

interface Template {
  stem: string;
  cuisine: string;
  price: number | null;
  formality: number;
  tags: string[];
  hours: HoursKey;
  menu?: MenuItem[];
}

const TEMPLATES: Template[] = [
  { stem: 'Lumen Trattoria', cuisine: 'italian', price: 2, formality: 35, tags: ['casual', 'family', 'wine'], hours: 'lunchdinner',
    menu: [
      m('Spaghetti al limone', { acidity: 0.7, richness: 0.4, umami: 0.4 }, ['silky'], ['boil'], ['spaghetti (wheat)', 'lemon', 'butter', 'parmesan'], true),
      m('Charred octopus, potatoes, salsa verde', { smokeChar: 0.8, acidity: 0.5, aromaticIntensity: 0.5 }, ['crisp', 'tender'], ['char'], ['octopus', 'potato', 'parsley', 'capers', 'olive oil'], true),
      m('Veal ragù pappardelle', { richness: 0.8, umami: 0.8 }, ['silky'], ['braise'], ['pasta (wheat, egg)', 'veal', 'tomato', 'wine'], true),
    ] },
  { stem: 'Kumo Counter', cuisine: 'japanese', price: 2, formality: 30, tags: ['counter', 'casual'], hours: 'dinner',
    menu: [
      m('Tuna tataki with ponzu', { acidity: 0.7, umami: 0.6, mineralClean: 0.7 }, ['silky'], ['sear', 'raw'], ['tuna', 'soy', 'yuzu', 'spring onion'], true),
      m('Charcoal chicken skewers with tare', { smokeChar: 0.8, sweet: 0.6, umami: 0.5 }, ['chewy'], ['grill'], ['chicken', 'soy', 'mirin', 'sugar'], true),
      m('Miso black cod', { umami: 0.8, sweet: 0.4, richness: 0.6 }, ['silky'], ['roast'], ['black cod', 'miso', 'mirin', 'sake'], true),
    ] },
  { stem: 'Old Harbour Grill', cuisine: 'steakhouse', price: 3, formality: 50, tags: ['lively', 'sharing', 'wine'], hours: 'dinner',
    menu: [
      m('Charred bavette with chimichurri', { smokeChar: 0.9, richness: 0.6, acidity: 0.4 }, ['chewy'], ['grill'], ['beef', 'parsley', 'garlic', 'vinegar', 'chilli'], true),
      m('Smoked aubergine, yogurt and pomegranate', { smokeChar: 0.8, acidity: 0.5 }, ['creamy'], ['char'], ['aubergine', 'yogurt', 'pomegranate', 'sesame'], true),
      m('Sticky glazed short rib', { sweet: 0.8, richness: 0.9, smokeChar: 0.5 }, ['tender'], ['braise', 'grill'], ['beef', 'honey', 'soy'], true),
    ] },
  { stem: 'Maison Ardoise', cuisine: 'french', price: 3, formality: 70, tags: ['intimate', 'wine', 'refined'], hours: 'dinner',
    menu: [
      m('Sole meunière', { richness: 0.7, acidity: 0.5 }, ['tender'], ['fry'], ['sole', 'butter', 'flour (wheat)', 'lemon'], true),
      m('Duck breast, cherries, jus', { richness: 0.8, sweet: 0.5, umami: 0.6 }, ['tender'], ['sear'], ['duck', 'cherries', 'stock'], false),
    ] },
  { stem: 'Cedar & Sumac', cuisine: 'lebanese', price: 2, formality: 40, tags: ['sharing', 'lively'], hours: 'lunchdinner',
    menu: [
      m('Fattoush', { acidity: 0.8, aromaticIntensity: 0.7, mineralClean: 0.5 }, ['crunchy'], ['raw'], ['lettuce', 'tomato', 'sumac', 'pitta (wheat)', 'mint'], true),
      m('Charred lamb shish', { smokeChar: 0.8, aromaticSpice: 0.6 }, ['chewy'], ['grill'], ['lamb', 'spices', 'onion'], true),
      m('Hummus with spiced lamb', { umami: 0.5, aromaticSpice: 0.6, richness: 0.6 }, ['creamy'], ['simmer'], null, false, 'Ingredients not published by the venue'),
    ] },
  { stem: 'Saffron Room', cuisine: 'indian', price: 2, formality: 55, tags: ['sharing', 'intimate'], hours: 'dinner',
    menu: [
      m('Tandoori monkfish', { smokeChar: 0.7, aromaticSpice: 0.7, heat: 0.4 }, ['tender'], ['grill'], ['monkfish', 'yogurt', 'spices'], true),
      m('Black dal', { richness: 0.8, umami: 0.6, aromaticSpice: 0.6 }, ['silky'], ['simmer'], ['black lentils', 'butter', 'cream', 'tomato', 'spices'], true),
      m('Lamb vindaloo', { heat: 0.9, acidity: 0.5, aromaticSpice: 0.7 }, ['tender'], ['braise'], ['lamb', 'chilli', 'vinegar', 'spices'], true),
    ] },
  { stem: 'Ceviche Lab', cuisine: 'peruvian', price: 2, formality: 30, tags: ['casual', 'lively'], hours: 'lunchdinner',
    menu: [
      m('Sea bass ceviche, leche de tigre', { acidity: 0.9, mineralClean: 0.8, heat: 0.3 }, ['silky'], ['raw', 'cure'], ['sea bass', 'lime', 'chilli', 'red onion', 'coriander'], true),
      m('Anticuchos (grilled beef heart)', { smokeChar: 0.8, umami: 0.6, heat: 0.4 }, ['chewy'], ['grill'], ['beef heart', 'aji panca', 'vinegar'], true),
    ] },
  { stem: 'Brasa Taqueria', cuisine: 'mexican', price: 1, formality: 15, tags: ['casual', 'lively', 'quick'], hours: 'late' },
  { stem: 'Jade Garden Teahouse', cuisine: 'chinese', price: 2, formality: 40, tags: ['sharing', 'family'], hours: 'lunchdinner' },
  { stem: 'Baan Lemongrass', cuisine: 'thai', price: 1, formality: 20, tags: ['casual'], hours: 'dinner' },
  { stem: 'Nordlys Table', cuisine: 'nordic', price: 4, formality: 85, tags: ['formal', 'tasting', 'refined'], hours: 'dinner' },
  { stem: 'Riva Fish Market', cuisine: 'seafood', price: 3, formality: 45, tags: ['casual', 'outdoor', 'wine'], hours: 'lunchdinner',
    menu: [
      m('Grilled whole bream, lemon, herbs', { smokeChar: 0.6, acidity: 0.6, mineralClean: 0.7 }, ['crisp', 'tender'], ['grill'], ['bream', 'lemon', 'parsley', 'olive oil'], true),
      m('Linguine with clams', { mineralClean: 0.6, acidity: 0.4, umami: 0.5 }, ['silky'], ['steam'], ['linguine (wheat)', 'clams', 'garlic', 'white wine', 'parsley'], true),
    ] },
  { stem: 'Kimchi House', cuisine: 'korean', price: 2, formality: 25, tags: ['lively', 'sharing'], hours: 'late' },
  { stem: 'Taverna Ammos', cuisine: 'greek', price: 2, formality: 30, tags: ['outdoor', 'family', 'sharing'], hours: 'lunchdinner' },
  { stem: 'Atelier Pâtisserie Café', cuisine: 'french', price: 1, formality: 25, tags: ['quick', 'casual'], hours: 'lunch' },
  { stem: 'Casa Brasa', cuisine: 'spanish', price: 2, formality: 40, tags: ['sharing', 'wine', 'lively'], hours: 'late' },
  { stem: 'Medina Kitchen', cuisine: 'north-african', price: 2, formality: 40, tags: ['sharing', 'intimate'], hours: 'unknown' },
  { stem: 'Green Lantern', cuisine: 'vegetarian', price: 2, formality: 30, tags: ['casual'], hours: 'lunchdinner' },
  { stem: 'Pho Corner', cuisine: 'vietnamese', price: 1, formality: 15, tags: ['casual', 'quick'], hours: 'lunchdinner' },
  { stem: 'Salt & Ember', cuisine: 'steakhouse', price: 4, formality: 75, tags: ['formal', 'wine'], hours: 'dinner' },
  { stem: 'Addis Table', cuisine: 'ethiopian', price: 1, formality: 25, tags: ['sharing', 'casual'], hours: 'unknown' },
  { stem: 'Riviera Bistro', cuisine: 'mediterranean', price: 3, formality: 60, tags: ['intimate', 'outdoor', 'wine'], hours: 'dinner' },
  { stem: 'Osteria del Porto', cuisine: 'italian', price: 3, formality: 55, tags: ['intimate', 'wine'], hours: 'dinner' },
  { stem: 'Umami Ramen Bar', cuisine: 'japanese', price: 1, formality: 15, tags: ['counter', 'quick', 'casual'], hours: 'late' },
];

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

function cityRefFromGazetteer(c: GazetteerCity): CityRef {
  return {
    id: c.id, provider: 'demo', name: c.name, region: c.region, country: c.country, countryCode: c.countryCode,
    lat: c.lat, lng: c.lng, timeZone: c.timeZone, viewport: null,
    neighbours: (c.neighbours ?? []).map((id) => ({ id, name: gazetteerById(id)?.name ?? id })),
  };
}

export class DemoPlacesProvider implements PlacesProvider {
  readonly name = 'demo';
  readonly isDemo = true;
  readonly attribution = 'Demo data — fictional venues for testing. Not real places.';

  async autocomplete(q: string): Promise<CitySuggestion[]> {
    return searchGazetteer(q).map((c) => ({ id: c.id, provider: this.name, name: c.name, secondary: [c.region !== c.name && c.region !== c.country ? c.region : null, c.country].filter(Boolean).join(', ') }));
  }

  async resolveCity(id: string): Promise<CityRef | null> {
    const c = gazetteerById(id);
    return c ? cityRefFromGazetteer(c) : null;
  }

  venuesFor(city: CityRef): ProviderPlace[] {
    const g = gazetteerById(city.id);
    const size = g?.demoSize ?? 12;
    const offset = hash(city.id) % TEMPLATES.length;
    const out: ProviderPlace[] = [];
    for (let k = 0; k < size; k++) {
      const t = TEMPLATES[(offset + k) % TEMPLATES.length];
      const h = hash(`${city.id}:${k}`);
      const dLat = (((h % 2000) / 1000) - 1) * 0.012;
      const dLng = ((((h >> 11) % 2000) / 1000) - 1) * 0.016;
      const status: ProviderPlace['businessStatus'] = size >= 8 && k === 2 ? 'CLOSED_PERMANENTLY' : size >= 8 && k === 5 ? 'CLOSED_TEMPORARILY' : 'OPERATIONAL';
      out.push({
        provider: this.name,
        providerPlaceId: `demo:${city.id}:${k}`,
        isDemo: true,
        name: `Demo · ${t.stem}`,
        address: `Fictional address ${k + 1}, ${city.name} — demo data, not a real place`,
        neighbourhood: null,
        city: city.name,
        cityId: city.id,
        country: city.country,
        countryCode: city.countryCode,
        lat: Math.round((city.lat + dLat) * 1e5) / 1e5,
        lng: Math.round((city.lng + dLng) * 1e5) / 1e5,
        cuisine: t.cuisine,
        types: ['restaurant'],
        priceLevel: t.price,
        rating: null, // no fabricated ratings, even in demo
        ratingCount: null,
        businessStatus: status,
        hours: HOURS[t.hours],
        timeZone: city.timeZone,
        website: null,
        mapsUrl: null,
        phone: null,
        reservationUrl: null,
        photos: [],
        attributes: { formality: t.formality, tags: t.tags, menu: t.menu ? { source: 'Demo menu (fictional, for testing)', items: t.menu } : null },
        attribution: this.attribution,
      });
    }
    return out;
  }

  async searchRestaurants(city: CityRef, opts: { pageToken?: string | null; cuisine?: string | null }): Promise<SearchPage> {
    const all = this.venuesFor(city).filter((p) => !opts.cuisine || p.cuisine === opts.cuisine);
    const start = opts.pageToken ? Number(opts.pageToken) : 0;
    const page = all.slice(start, start + 20);
    return { places: page, nextPageToken: start + 20 < all.length ? String(start + 20) : null };
  }

  async getPlace(providerPlaceId: string): Promise<ProviderPlace | null> {
    const [, cityId, k] = providerPlaceId.split(':');
    const c = gazetteerById(cityId);
    if (!c) return null;
    return this.venuesFor(cityRefFromGazetteer(c))[Number(k)] ?? null;
  }
}
