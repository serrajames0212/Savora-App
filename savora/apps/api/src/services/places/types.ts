import type { OpeningHours } from './hours';

export interface CityRef {
  id: string; // provider place id (google) or gazetteer id (demo)
  provider: string;
  name: string;
  region: string;
  country: string;
  countryCode: string;
  lat: number;
  lng: number;
  timeZone: string;
  viewport?: { low: { latitude: number; longitude: number }; high: { latitude: number; longitude: number } } | null;
  neighbours?: { id: string; name: string }[];
}

export interface CitySuggestion {
  id: string;
  provider: string;
  name: string;
  secondary: string; // "Alpes-Maritimes, France"
}

export interface MenuItem {
  name: string;
  description?: string;
  /** Ingredients as published by the source; null = not published */
  ingredients: string[] | null;
  /** true only when the source states allergens / cross-contact completely */
  allergenInfoComplete: boolean;
  flavor: Record<string, number>;
  textures: string[];
  techniques: string[];
  price?: number | null;
}

export interface ProviderPlace {
  provider: string;
  providerPlaceId: string;
  isDemo: boolean;
  name: string;
  address: string | null;
  neighbourhood: string | null;
  city: string | null;
  cityId: string | null;
  country: string | null;
  countryCode: string | null;
  lat: number | null;
  lng: number | null;
  cuisine: string | null;
  types: string[];
  priceLevel: number | null;
  rating: number | null;
  ratingCount: number | null;
  businessStatus: 'OPERATIONAL' | 'CLOSED_TEMPORARILY' | 'CLOSED_PERMANENTLY' | null;
  hours: OpeningHours | null;
  timeZone: string | null;
  website: string | null;
  mapsUrl: string | null;
  phone: string | null;
  reservationUrl: string | null;
  photos: { ref: string; width: number; height: number; attribution: string; attributionUrl?: string | null }[];
  attributes: { formality: number | null; tags: string[]; menu: { source: string; items: MenuItem[] } | null };
  attribution: string;
}

export interface SearchPage {
  places: ProviderPlace[];
  nextPageToken: string | null;
}

export interface PlacesProvider {
  readonly name: string;
  readonly isDemo: boolean;
  readonly attribution: string;
  autocomplete(q: string, sessionToken?: string | null): Promise<CitySuggestion[]>;
  resolveCity(id: string, sessionToken?: string | null): Promise<CityRef | null>;
  searchRestaurants(city: CityRef, opts: { pageToken?: string | null; cuisine?: string | null }): Promise<SearchPage>;
  getPlace(providerPlaceId: string): Promise<ProviderPlace | null>;
  photoUrl?(ref: string, maxWidth: number): Promise<string | null>;
}

export class ProviderUnavailableError extends Error {
  constructor(message: string, public readonly retryable = true) {
    super(message);
  }
}
