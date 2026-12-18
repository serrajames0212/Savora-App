/**
 * Discovery search: provider → dedupe by provider id → validate status,
 * boundary and hours → rank. Venue facts come only from the provider; the
 * explanations come only from the ranking engine.
 */
import { Prisma, type Place } from '@prisma/client';
import prisma from '../../lib/prisma';
import { loadProfile } from '../taste/store';
import { rankVenue, type RankResult } from '../taste/ranking';
import { PRICE_LEVEL_EUR } from '../taste/rankingConfig';
import { cuisineLabel } from '../taste/dimensions';
import { openStatusAt, zonedInstant, type OpeningHours, type OpenStatus } from './hours';
import type { CityRef, PlacesProvider, ProviderPlace } from './types';

export const MIN_GOOD_POOL = 15;
export const PAGE_SIZE = 8;
const MAX_PROVIDER_PAGES = 3;

export interface SearchParams {
  date: string; // YYYY-MM-DD local
  time: string; // HH:MM local
  partySize: number;
  budgetPerPerson: number | null;
  occasion: string | null;
  cuisine: string | null;
  openAtTime: boolean;
  includeNeighbours: string[];
}

export async function upsertPlace(pp: ProviderPlace): Promise<Place> {
  const data = {
    isDemo: pp.isDemo, name: pp.name, address: pp.address, neighbourhood: pp.neighbourhood, city: pp.city, country: pp.country,
    lat: pp.lat, lng: pp.lng, cuisine: pp.cuisine, types: pp.types, priceLevel: pp.priceLevel, rating: pp.rating, ratingCount: pp.ratingCount,
    businessStatus: pp.businessStatus, hours: pp.hours ? (pp.hours as unknown as Prisma.InputJsonValue) : Prisma.JsonNull, timeZone: pp.timeZone, website: pp.website,
    mapsUrl: pp.mapsUrl, phone: pp.phone, reservationUrl: pp.reservationUrl, photos: pp.photos as unknown as Prisma.InputJsonValue,
    attributes: { ...pp.attributes, cityId: pp.cityId, countryCode: pp.countryCode } as unknown as Prisma.InputJsonValue,
    attribution: pp.attribution, fetchedAt: new Date(),
  };
  return prisma.place.upsert({
    where: { provider_providerPlaceId: { provider: pp.provider, providerPlaceId: pp.providerPlaceId } },
    create: { provider: pp.provider, providerPlaceId: pp.providerPlaceId, ...data },
    update: data,
  });
}

const km = (a: { lat: number; lng: number }, b: { lat: number | null; lng: number | null }): number | null => {
  if (b.lat === null || b.lng === null) return null;
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(x)) * 10) / 10;
};

/** Strict boundary: same city id (demo) or same country + locality (live). */
function inBoundary(pp: ProviderPlace, cities: CityRef[]): boolean {
  return cities.some((c) => (pp.cityId ? pp.cityId === c.id : pp.countryCode === c.countryCode && (!pp.city || pp.city.toLowerCase() === c.name.toLowerCase())));
}

export interface EvaluatedPlace {
  place: Place;
  openStatus: OpenStatus;
  distanceKm: number | null;
  rank: RankResult;
  outOfArea: string | null;
}

export async function collectPlaces(provider: PlacesProvider, cities: CityRef[], cuisine: string | null): Promise<{ places: ProviderPlace[]; providerPagesFetched: number }> {
  const byId = new Map<string, ProviderPlace>();
  let pages = 0;
  for (const c of cities) {
    let token: string | null = null;
    for (let i = 0; i < MAX_PROVIDER_PAGES; i++) {
      const page = await provider.searchRestaurants(c, { pageToken: token, cuisine });
      pages++;
      for (const p of page.places) if (!byId.has(p.providerPlaceId)) byId.set(p.providerPlaceId, p);
      token = page.nextPageToken;
      if (!token) break;
    }
  }
  return { places: [...byId.values()], providerPagesFetched: pages };
}

export async function evaluate(
  userId: string,
  primary: CityRef,
  cities: CityRef[],
  providerPlaces: ProviderPlace[],
  params: SearchParams
): Promise<{ results: EvaluatedPlace[]; excluded: { closedPermanently: number; closedTemporarily: number; closedAtTime: number; outside: number } }> {
  const profile = await loadProfile(userId);
  if (!profile) throw new Error('no profile');
  const at = zonedInstant(params.date, params.time, primary.timeZone);
  const excluded = { closedPermanently: 0, closedTemporarily: 0, closedAtTime: 0, outside: 0 };
  const results: EvaluatedPlace[] = [];
  const timeLabel = `at ${params.time} on ${new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: primary.timeZone }).format(at)}`;

  for (const pp of providerPlaces) {
    if (!inBoundary(pp, cities)) {
      excluded.outside++;
      continue;
    }
    if (pp.businessStatus === 'CLOSED_PERMANENTLY') {
      excluded.closedPermanently++;
      await upsertPlace(pp); // keep the record so a saved place can show it closed
      continue;
    }
    if (pp.businessStatus === 'CLOSED_TEMPORARILY') {
      excluded.closedTemporarily++;
      continue;
    }
    const status = openStatusAt(pp.hours as OpeningHours | null, at, pp.timeZone ?? primary.timeZone);
    if (params.openAtTime && status === 'closed') {
      excluded.closedAtTime++;
      continue;
    }
    const place = await upsertPlace(pp);
    const distanceKm = km(primary, pp);
    const rank = rankVenue(
      { id: place.id, name: place.name, cuisine: place.cuisine, priceLevel: place.priceLevel, distanceKm, openStatus: status, formality: pp.attributes.formality, tags: pp.attributes.tags },
      profile,
      { budgetPerPerson: params.budgetPerPerson, occasion: params.occasion, timeLabel }
    );
    results.push({ place, openStatus: status, distanceKm, rank, outOfArea: pp.cityId && pp.cityId !== primary.id ? pp.city : null });
  }
  results.sort((a, b) => b.rank.score - a.rank.score || a.place.name.localeCompare(b.place.name));
  return { results, excluded };
}

export function placeCard(e: { place: Place; openStatus: OpenStatus; distanceKm: number | null; rank: RankResult; outOfArea?: string | null }) {
  const attrs = (e.place.attributes ?? {}) as { tags?: string[] };
  return {
    id: e.place.id,
    name: e.place.name,
    isDemo: e.place.isDemo,
    cuisine: e.place.cuisine,
    cuisineLabel: e.place.cuisine ? cuisineLabel(e.place.cuisine) : null,
    address: e.place.address,
    neighbourhood: e.place.neighbourhood,
    city: e.place.city,
    priceLevel: e.place.priceLevel,
    priceLabel: e.place.priceLevel ? PRICE_LEVEL_EUR[e.place.priceLevel]?.label ?? null : null,
    rating: e.place.rating,
    ratingCount: e.place.ratingCount,
    openStatus: e.openStatus,
    distanceKm: e.distanceKm,
    tags: attrs.tags ?? [],
    fit: e.rank.fit,
    confidence: e.rank.confidence,
    reasons: e.rank.reasons.map((r) => r.text),
    tradeOff: e.rank.tradeOff,
    outOfArea: e.outOfArea ?? null,
    photo: Array.isArray(e.place.photos) && (e.place.photos as unknown[]).length ? `/api/places/${e.place.id}/photo/0` : null,
    attribution: e.place.attribution,
  };
}
