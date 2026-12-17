import { DemoPlacesProvider } from './demo';
import { GooglePlacesProvider } from './google';
import type { PlacesProvider } from './types';

let cached: PlacesProvider | null | undefined;

/**
 * Live provider when GOOGLE_PLACES_API_KEY is set. Otherwise the clearly
 * labelled demo provider, unless PALIATO_DEMO_PLACES=0 (then: unavailable).
 */
export function placesProvider(): PlacesProvider | null {
  if (cached !== undefined) return cached;
  if (process.env.GOOGLE_PLACES_API_KEY) cached = new GooglePlacesProvider(process.env.GOOGLE_PLACES_API_KEY);
  else if (process.env.PALIATO_DEMO_PLACES !== '0') cached = new DemoPlacesProvider();
  else cached = null;
  return cached;
}

export function providerByName(name: string): PlacesProvider | null {
  const p = placesProvider();
  if (p?.name === name) return p;
  if (name === 'demo') return new DemoPlacesProvider();
  return null;
}

/** Test hook */
export function setPlacesProviderForTests(p: PlacesProvider | null | undefined): void {
  cached = p;
}
