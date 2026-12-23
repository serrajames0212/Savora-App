/**
 * Discover: real places only. Venue facts come from the places provider; the
 * ranking engine supplies fit and reasons. When no provider is configured the
 * response says so rather than inventing venues.
 */
import { Router, Response } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import prisma from '../lib/prisma';
import { authMiddleware, AuthRequest } from '../middleware/auth';
import { track } from '../lib/events';
import { placesProvider } from '../services/places';
import { gazetteerById, searchGazetteer } from '../services/places/gazetteer';
import { collectPlaces, evaluate, MIN_GOOD_POOL, PAGE_SIZE, placeCard, type EvaluatedPlace, type SearchParams } from '../services/places/discovery';
import { ProviderUnavailableError, type CityRef, type PlacesProvider } from '../services/places/types';
import { checkAllowance, consumeAllowance } from '../services/billing/plans';
import { normaliseCuisine } from '../services/taste/dimensions';
import { openStatusAt, zonedInstant, type OpeningHours } from '../services/places/hours';

const router = Router();
router.use(authMiddleware);

function unavailable(res: Response) {
  res.status(503).json({
    error: 'Restaurant search is not available right now.',
    code: 'provider_unavailable',
    detail: 'No places provider is configured. Paliato will not invent restaurants.',
  });
}

router.get('/provider', (_req, res) => {
  const p = placesProvider();
  res.json({ available: !!p, provider: p?.name ?? null, isDemo: p?.isDemo ?? false, attribution: p?.attribution ?? null });
});

router.get('/cities', async (req: AuthRequest, res: Response) => {
  const q = String(req.query.q ?? '').slice(0, 80);
  const p = placesProvider();
  if (!p) return unavailable(res);
  if (q.trim().length < 2) return void res.json({ suggestions: [] });
  try {
    res.json({ suggestions: await p.autocomplete(q, typeof req.query.session === 'string' ? req.query.session : null), provider: p.name });
  } catch (e) {
    if (e instanceof ProviderUnavailableError) return unavailable(res);
    throw e;
  }
});

async function resolveNeighbours(p: PlacesProvider, city: CityRef): Promise<{ id: string; name: string }[]> {
  if (city.neighbours?.length) return city.neighbours;
  // Live provider: use the gazetteer's adjacency by name, resolved through the provider.
  const g = searchGazetteer(city.name, 3).find((c) => c.countryCode === city.countryCode);
  if (!g?.neighbours?.length) return [];
  const out: { id: string; name: string }[] = [];
  for (const nid of g.neighbours) {
    const n = gazetteerById(nid);
    if (!n) continue;
    const s = (await p.autocomplete(`${n.name}, ${n.country}`).catch(() => []))[0];
    if (s) out.push({ id: s.id, name: n.name });
  }
  return out;
}

const searchSchema = z.object({
  cityId: z.string().min(1).max(300),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  time: z.string().regex(/^\d{2}:\d{2}$/).default('20:00'),
  partySize: z.number().int().min(1).max(20).default(2),
  budgetPerPerson: z.number().min(0).max(2000).nullable().default(null),
  occasion: z.string().max(30).nullable().default(null),
  cuisine: z.string().max(40).nullable().default(null),
  openAtTime: z.boolean().default(true),
  includeNeighbours: z.array(z.string().max(300)).max(4).default([]),
  sessionToken: z.string().max(100).optional(),
});

function localDate(tz: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

async function sessionResponse(userId: string, sessionId: string) {
  const s = await prisma.discoverySession.findFirst({ where: { id: sessionId, userId } });
  if (!s) return null;
  const meta = s.params as unknown as { params: SearchParams; excluded: Record<string, number>; neighbours: { id: string; name: string }[]; validCount: number; cards: Record<string, ReturnType<typeof placeCard>> };
  const shown = s.seenIds.map((id) => meta.cards[id]).filter(Boolean);
  const remaining = s.placeIds.filter((id) => !s.seenIds.includes(id)).length;
  const city = s.city as unknown as CityRef & { label: string; providerName: string; isDemo: boolean };
  const lastPage = shown.slice(Math.max(0, Math.floor((shown.length - 1) / PAGE_SIZE) * PAGE_SIZE));
  return {
    sessionId: s.id,
    city: { id: city.id, name: city.name, country: city.country, label: city.label, timeZone: city.timeZone },
    provider: { name: city.providerName, isDemo: city.isDemo, note: s.providerNote },
    params: meta.params,
    results: lastPage,
    page: Math.ceil(shown.length / PAGE_SIZE),
    remaining,
    validCount: meta.validCount,
    excluded: meta.excluded,
    shortfall:
      meta.validCount < MIN_GOOD_POOL
        ? {
            message: `We found ${meta.validCount} ${city.isDemo ? 'demo' : 'verified'} restaurant${meta.validCount === 1 ? '' : 's'} open in ${city.name}${meta.params.openAtTime ? ` at ${meta.params.time}` : ''}. We only show places inside ${city.name}.`,
            neighbours: meta.neighbours.filter((n) => !meta.params.includeNeighbours.includes(n.id)),
          }
        : null,
  };
}

router.post('/search', async (req: AuthRequest, res: Response) => {
  const userId = req.userId!;
  const parsed = searchSchema.safeParse(req.body);
  if (!parsed.success) return void res.status(400).json({ error: 'Please check the search details.' });
  const p = placesProvider();
  if (!p) return unavailable(res);
  const { loadProfile } = await import('../services/taste/store');
  if (!(await loadProfile(userId))) return void res.status(409).json({ error: 'Finish your Taste Genome first, so we can rank places for you.', needsOnboarding: true });

  const allowance = await checkAllowance(userId, 'city');
  if (!allowance.allowed) {
    return void res.status(402).json({ error: `You have used today's ${allowance.limit} city searches on the free plan.`, code: 'limit_city', used: allowance.used, limit: allowance.limit });
  }

  try {
    const city = await p.resolveCity(parsed.data.cityId, parsed.data.sessionToken ?? null);
    if (!city) return void res.status(404).json({ error: 'We could not find that place. Please pick it from the list.' });
    const neighbours = await resolveNeighbours(p, city);
    const extra: CityRef[] = [];
    for (const nid of parsed.data.includeNeighbours) {
      if (!neighbours.some((n) => n.id === nid)) continue; // only offered neighbours, never silent expansion
      const n = await p.resolveCity(nid);
      if (n) extra.push(n);
    }
    const params: SearchParams = {
      date: parsed.data.date ?? localDate(city.timeZone),
      time: parsed.data.time,
      partySize: parsed.data.partySize,
      budgetPerPerson: parsed.data.budgetPerPerson,
      occasion: parsed.data.occasion,
      cuisine: normaliseCuisine(parsed.data.cuisine),
      openAtTime: parsed.data.openAtTime,
      includeNeighbours: extra.map((c) => c.id),
    };
    const cities = [city, ...extra];
    const { places } = await collectPlaces(p, cities, params.cuisine);
    const { results, excluded } = await evaluate(userId, city, cities, places, params);

    const cards: Record<string, ReturnType<typeof placeCard>> = {};
    for (const r of results) cards[r.place.id] = placeCard(r);
    const first = results.slice(0, PAGE_SIZE).map((r) => r.place.id);
    const label = [city.name, city.country !== city.name ? city.country : null].filter(Boolean).join(', ');
    const session = await prisma.discoverySession.create({
      data: {
        userId,
        city: { ...city, label, providerName: p.name, isDemo: p.isDemo } as unknown as Prisma.InputJsonValue,
        params: { params, excluded, neighbours, validCount: results.length, cards } as unknown as Prisma.InputJsonValue,
        placeIds: results.map((r) => r.place.id),
        seenIds: first,
        providerNote: p.isDemo ? 'These restaurants are made up for testing the app, and are labelled “Demo”. Real restaurants appear once a live places service is connected.' : p.attribution,
      },
    });
    if (results.length > 0) await consumeAllowance(userId, 'city');
    else track(userId, 'search_failed', { reason: 'no_valid_results' });
    res.json(await sessionResponse(userId, session.id));
  } catch (e) {
    if (e instanceof ProviderUnavailableError) {
      track(userId, 'search_failed', { reason: 'provider' });
      return void res.status(503).json({ error: 'The restaurant provider did not respond. Please try again.', code: 'provider_error', retryable: e.retryable });
    }
    throw e;
  }
});

router.get('/sessions/recent', async (req: AuthRequest, res: Response) => {
  const rows = await prisma.discoverySession.findMany({ where: { userId: req.userId! }, orderBy: { createdAt: 'desc' }, take: 5 });
  res.json({ sessions: rows.map((r) => ({ id: r.id, city: (r.city as { label?: string }).label ?? '', createdAt: r.createdAt, count: r.placeIds.length })) });
});

router.get('/sessions/:id', async (req: AuthRequest, res: Response) => {
  const s = await sessionResponse(req.userId!, req.params.id);
  if (!s) return void res.status(404).json({ error: 'Not found' });
  res.json(s);
});

/** "Show Me Different Restaurants": the next unseen ranked page. No new search, no allowance. */
router.post('/sessions/:id/different', async (req: AuthRequest, res: Response) => {
  const userId = req.userId!;
  const s = await prisma.discoverySession.findFirst({ where: { id: req.params.id, userId } });
  if (!s) return void res.status(404).json({ error: 'Not found' });
  const unseen = s.placeIds.filter((id) => !s.seenIds.includes(id));
  if (unseen.length === 0) {
    const body = await sessionResponse(userId, s.id);
    return void res.json({ ...body, results: [], exhausted: true, message: 'You have seen every verified restaurant that matches this search.' });
  }
  await prisma.discoverySession.update({ where: { id: s.id }, data: { seenIds: [...s.seenIds, ...unseen.slice(0, PAGE_SIZE)] } });
  res.json({ ...(await sessionResponse(userId, s.id)), exhausted: false });
});

// ─── place detail (stable id) ─────────────────────────────────────────────

export const placesRouter = Router();
/** Photo proxy: keeps the provider key on the server. */
placesRouter.get('/:id/photo/:n', async (req: AuthRequest, res: Response) => {
  const place = await prisma.place.findUnique({ where: { id: req.params.id } });
  const photos = (place?.photos ?? []) as { ref: string }[];
  const ph = photos[Number(req.params.n)];
  const p = placesProvider();
  if (!place || !ph || !p?.photoUrl || p.name !== place.provider) return void res.status(404).end();
  const url = await p.photoUrl(ph.ref, 800).catch(() => null);
  if (!url) return void res.status(404).end();
  res.redirect(302, url);
});

placesRouter.use(authMiddleware);

placesRouter.get('/:id', async (req: AuthRequest, res: Response) => {
  const userId = req.userId!;
  const place = await prisma.place.findUnique({ where: { id: req.params.id } });
  if (!place) return void res.status(404).json({ error: 'Not found' });
  const [{ loadProfile }, { loadConstraints }, { venueGuidance }, { rankVenue }] = await Promise.all([
    import('../services/taste/store'),
    import('../services/recipe/engine'),
    import('../services/places/guidance'),
    import('../services/taste/ranking'),
  ]);
  const profile = await loadProfile(userId);
  if (!profile) return void res.status(409).json({ error: 'Finish your taste profile first.', needsOnboarding: true });
  const constraints = await loadConstraints(userId);
  const attrs = (place.attributes ?? {}) as { formality?: number | null; tags?: string[]; menu?: { source: string; items: import('../services/places/types').MenuItem[] } | null };
  const tz = place.timeZone ?? 'UTC';
  const time = typeof req.query.time === 'string' && /^\d{2}:\d{2}$/.test(req.query.time) ? req.query.time : '20:00';
  const date = typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date) ? req.query.date : localDate(tz);
  const status = place.businessStatus === 'CLOSED_PERMANENTLY' ? 'closed' : openStatusAt(place.hours as OpeningHours | null, zonedInstant(date, time, tz), tz);
  const rank = rankVenue(
    { id: place.id, name: place.name, cuisine: place.cuisine, priceLevel: place.priceLevel, distanceKm: null, openStatus: status, formality: attrs.formality ?? null, tags: attrs.tags ?? [] },
    profile,
    { timeLabel: `at ${time}` }
  );
  const fav = await prisma.favorite.findFirst({ where: { userId, itemType: 'place', itemId: place.id } });
  const { describeHours } = await import('../services/places/hours');
  const dest = place.lat != null && place.lng != null ? `${place.lat},${place.lng}` : encodeURIComponent([place.name, place.address].filter(Boolean).join(', '));
  track(userId, 'recommendation_opened', { kind: 'place', demo: place.isDemo });
  res.json({
    place: {
      ...placeCard({ place, openStatus: status, distanceKm: null, rank }),
      businessStatus: place.businessStatus,
      closedPermanently: place.businessStatus === 'CLOSED_PERMANENTLY',
      hours: describeHours(place.hours as OpeningHours | null),
      timeZone: tz,
      website: place.website,
      phone: place.phone,
      reservationUrl: place.reservationUrl,
      mapsUrl: place.mapsUrl,
      directionsUrl: place.isDemo ? null : `https://www.google.com/maps/dir/?api=1&destination=${dest}${place.providerPlaceId && place.provider === 'google' ? `&destination_place_id=${place.providerPlaceId}` : ''}`,
      fetchedAt: place.fetchedAt,
      saved: !!fav,
      photos: Array.isArray(place.photos) ? (place.photos as { attribution: string }[]).map((ph, i) => ({ url: `/api/places/${place.id}/photo/${i}`, attribution: ph.attribution })) : [],
    },
    guidance: venueGuidance(place.cuisine, attrs.menu ?? null, profile, constraints),
  });
});

placesRouter.post('/:id/events', async (req: AuthRequest, res: Response) => {
  const kind = String(req.body?.kind ?? '');
  if (kind === 'directions') track(req.userId!, 'directions_requested');
  else if (kind === 'reservation') track(req.userId!, 'reservation_link_opened');
  else if (kind === 'visited') track(req.userId!, 'visit_confirmed');
  res.json({ ok: true });
});

export type { EvaluatedPlace };
export default router;
