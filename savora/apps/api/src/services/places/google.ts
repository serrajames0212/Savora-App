/**
 * Google Places API (New) provider. The key stays on the server.
 * - City autocomplete restricted to locality-level types
 * - Restaurant search restricted to the city's viewport (no silent spill into
 *   neighbouring countries), deduplicated by place id, paged with nextPageToken
 * - Only place ids are kept long-term; other fields are refreshed on open
 * Attribution and photo author attributions are returned for display.
 * NOTE: not exercised live in the build environment (no key). Covered by
 * contract tests with recorded-shape fixtures.
 */
import { normaliseCuisine } from '../taste/dimensions';
import type { OpeningHours } from './hours';
import { ProviderUnavailableError, type CityRef, type CitySuggestion, type PlacesProvider, type ProviderPlace, type SearchPage } from './types';

const BASE = 'https://places.googleapis.com/v1';
const TIMEOUT_MS = 8000;

const SEARCH_FIELDS = [
  'places.id', 'places.displayName', 'places.formattedAddress', 'places.shortFormattedAddress', 'places.location', 'places.types',
  'places.primaryType', 'places.priceLevel', 'places.rating', 'places.userRatingCount', 'places.businessStatus',
  'places.regularOpeningHours', 'places.currentOpeningHours', 'places.utcOffsetMinutes', 'places.addressComponents',
  'places.websiteUri', 'places.googleMapsUri', 'places.photos', 'places.reservable', 'places.servesDinner', 'places.servesWine',
  'places.goodForGroups', 'places.outdoorSeating', 'places.servesVegetarianFood', 'nextPageToken',
].join(',');

const PRICE: Record<string, number> = {
  PRICE_LEVEL_INEXPENSIVE: 1, PRICE_LEVEL_MODERATE: 2, PRICE_LEVEL_EXPENSIVE: 3, PRICE_LEVEL_VERY_EXPENSIVE: 4,
};

interface GAddressComponent { longText: string; shortText: string; types: string[] }
interface GPlace {
  id: string;
  displayName?: { text: string };
  formattedAddress?: string;
  location?: { latitude: number; longitude: number };
  types?: string[];
  primaryType?: string;
  priceLevel?: string;
  rating?: number;
  userRatingCount?: number;
  businessStatus?: ProviderPlace['businessStatus'];
  regularOpeningHours?: { periods?: { open: { day: number; hour: number; minute: number }; close?: { day: number; hour: number; minute: number } }[] };
  currentOpeningHours?: { specialDays?: { date: { year: number; month: number; day: number } }[] };
  addressComponents?: GAddressComponent[];
  websiteUri?: string;
  googleMapsUri?: string;
  nationalPhoneNumber?: string;
  photos?: { name: string; widthPx: number; heightPx: number; authorAttributions?: { displayName: string; uri?: string }[] }[];
  reservable?: boolean;
  servesWine?: boolean;
  goodForGroups?: boolean;
  outdoorSeating?: boolean;
  timeZone?: { id: string };
}

export class GooglePlacesProvider implements PlacesProvider {
  readonly name = 'google';
  readonly isDemo = false;
  readonly attribution = 'Place data © Google';
  constructor(private readonly key: string, private readonly fetchImpl: typeof fetch = fetch) {}

  private async call<T>(path: string, init: { method: 'GET' | 'POST'; body?: unknown; fieldMask: string }): Promise<T> {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const res = await this.fetchImpl(`${BASE}${path}`, {
        method: init.method,
        headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': this.key, 'X-Goog-FieldMask': init.fieldMask },
        body: init.body ? JSON.stringify(init.body) : undefined,
        signal: ctrl.signal,
      });
      if (res.status === 429) throw new ProviderUnavailableError('Places provider rate limit reached', true);
      if (!res.ok) throw new ProviderUnavailableError(`Places provider error ${res.status}`, res.status >= 500);
      return (await res.json()) as T;
    } catch (err) {
      if (err instanceof ProviderUnavailableError) throw err;
      throw new ProviderUnavailableError('Places provider unreachable', true);
    } finally {
      clearTimeout(t);
    }
  }

  async autocomplete(q: string, sessionToken?: string | null): Promise<CitySuggestion[]> {
    const data = await this.call<{ suggestions?: { placePrediction?: { placeId: string; structuredFormat?: { mainText?: { text: string }; secondaryText?: { text: string } } } }[] }>(
      '/places:autocomplete',
      {
        method: 'POST',
        fieldMask: 'suggestions.placePrediction.placeId,suggestions.placePrediction.structuredFormat',
        body: { input: q, includedPrimaryTypes: ['locality', 'administrative_area_level_3', 'sublocality', 'neighborhood', 'country'], sessionToken: sessionToken ?? undefined, languageCode: 'en' },
      }
    );
    return (data.suggestions ?? [])
      .map((s) => s.placePrediction)
      .filter((p): p is NonNullable<typeof p> => !!p)
      .map((p) => ({ id: p.placeId, provider: this.name, name: p.structuredFormat?.mainText?.text ?? '', secondary: p.structuredFormat?.secondaryText?.text ?? '' }));
  }

  async resolveCity(id: string, sessionToken?: string | null): Promise<CityRef | null> {
    const p = await this.call<GPlace & { viewport?: CityRef['viewport'] }>(`/places/${encodeURIComponent(id)}${sessionToken ? `?sessionToken=${encodeURIComponent(sessionToken)}` : ''}`, {
      method: 'GET',
      fieldMask: 'id,displayName,location,viewport,addressComponents,timeZone',
    });
    if (!p?.location) return null;
    const comp = (t: string) => p.addressComponents?.find((c) => c.types.includes(t));
    return {
      id: p.id,
      provider: this.name,
      name: p.displayName?.text ?? '',
      region: comp('administrative_area_level_1')?.longText ?? '',
      country: comp('country')?.longText ?? '',
      countryCode: comp('country')?.shortText ?? '',
      lat: p.location.latitude,
      lng: p.location.longitude,
      timeZone: p.timeZone?.id ?? 'UTC',
      viewport: p.viewport ?? null,
    };
  }

  async searchRestaurants(city: CityRef, opts: { pageToken?: string | null; cuisine?: string | null }): Promise<SearchPage> {
    const body: Record<string, unknown> = {
      textQuery: `${opts.cuisine ? `${opts.cuisine} ` : ''}restaurants in ${city.name}`,
      includedType: 'restaurant',
      pageSize: 20,
      languageCode: 'en',
      pageToken: opts.pageToken ?? undefined,
    };
    if (city.viewport) body.locationRestriction = { rectangle: city.viewport };
    else body.locationBias = { circle: { center: { latitude: city.lat, longitude: city.lng }, radius: 5000 } };
    const data = await this.call<{ places?: GPlace[]; nextPageToken?: string }>('/places:searchText', { method: 'POST', body, fieldMask: SEARCH_FIELDS });
    return { places: (data.places ?? []).map((p) => this.toPlace(p, city)), nextPageToken: data.nextPageToken ?? null };
  }

  async getPlace(providerPlaceId: string): Promise<ProviderPlace | null> {
    const fields = SEARCH_FIELDS.split(',').filter((f) => f !== 'nextPageToken').map((f) => f.replace(/^places\./, '')).concat(['nationalPhoneNumber', 'timeZone']).join(',');
    const p = await this.call<GPlace>(`/places/${encodeURIComponent(providerPlaceId)}`, { method: 'GET', fieldMask: fields });
    return p?.id ? this.toPlace(p, null) : null;
  }

  async photoUrl(ref: string, maxWidth: number): Promise<string | null> {
    const data = await this.call<{ photoUri?: string }>(`/${ref}/media?maxWidthPx=${maxWidth}&skipHttpRedirect=true`, { method: 'GET', fieldMask: '*' });
    return data.photoUri ?? null;
  }

  toPlace(p: GPlace, city: CityRef | null): ProviderPlace {
    const comp = (t: string) => p.addressComponents?.find((c) => c.types.includes(t));
    const locality = comp('locality')?.longText ?? comp('postal_town')?.longText ?? null;
    const countryCode = comp('country')?.shortText ?? null;
    const types = p.types ?? [];
    const priceLevel = p.priceLevel ? PRICE[p.priceLevel] ?? null : null;
    const fine = types.includes('fine_dining_restaurant');
    const formality = fine ? 85 : priceLevel ? [20, 40, 62, 80][priceLevel - 1] : null;
    const tags: string[] = [];
    if (fine) tags.push('formal', 'refined');
    if (p.servesWine) tags.push('wine');
    if (p.goodForGroups) tags.push('sharing', 'lively');
    if (p.outdoorSeating) tags.push('outdoor');
    if (types.includes('fast_food_restaurant') || types.includes('meal_takeaway')) tags.push('quick', 'casual');
    if (priceLevel !== null && priceLevel <= 2 && !fine) tags.push('casual');
    const closed = (p.currentOpeningHours?.specialDays ?? []).map((d) => `${d.date.year}-${String(d.date.month).padStart(2, '0')}-${String(d.date.day).padStart(2, '0')}`);
    const hours: OpeningHours | null = p.regularOpeningHours?.periods?.length
      ? { periods: p.regularOpeningHours.periods.map((x) => ({ open: x.open, close: x.close ?? null })), closedDates: [] }
      : null;
    void closed; // special days only mark that hours differ; we do not assume they are closures
    return {
      provider: this.name,
      providerPlaceId: p.id,
      isDemo: false,
      name: p.displayName?.text ?? 'Unnamed place',
      address: p.formattedAddress ?? null,
      neighbourhood: comp('sublocality')?.longText ?? comp('neighborhood')?.longText ?? null,
      city: locality,
      cityId: city && locality && locality.toLowerCase() === city.name.toLowerCase() ? city.id : null,
      country: comp('country')?.longText ?? null,
      countryCode,
      lat: p.location?.latitude ?? null,
      lng: p.location?.longitude ?? null,
      cuisine: normaliseCuisine(p.primaryType ?? types.find((t) => t.endsWith('_restaurant')) ?? null),
      types,
      priceLevel,
      rating: p.rating ?? null,
      ratingCount: p.userRatingCount ?? null,
      businessStatus: p.businessStatus ?? null,
      hours,
      timeZone: p.timeZone?.id ?? city?.timeZone ?? null,
      website: p.websiteUri ?? null,
      mapsUrl: p.googleMapsUri ?? null,
      phone: p.nationalPhoneNumber ?? null,
      reservationUrl: null, // only shown when the venue publishes an official link
      photos: (p.photos ?? []).slice(0, 4).map((ph) => ({
        ref: ph.name, width: ph.widthPx, height: ph.heightPx,
        attribution: ph.authorAttributions?.[0]?.displayName ?? 'Google', attributionUrl: ph.authorAttributions?.[0]?.uri ?? null,
      })),
      attributes: { formality, tags: [...new Set(tags)], menu: null },
      attribution: this.attribution,
    };
  }
}
