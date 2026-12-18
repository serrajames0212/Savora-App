/**
 * Transparent first ranking model. Every reason shown to the person is built
 * from the same component scores used to order the list. No model writes a
 * number or a reason here.
 */
import type { ConfidenceLabel, FitLabel, RankedReason } from '@paliato/shared-types';
import {
  CUISINE_FLAVOR_PRIOR,
  FLAVOR_DIMS,
  FLAVOR_LABEL,
  cuisineLabel,
  type FlavorDim,
} from './dimensions';
import type { ComputedProfile } from './profile';
import { DISH_WEIGHTS, FIT_THRESHOLDS, PRICE_LEVEL_EUR, VENUE_WEIGHTS } from './rankingConfig';

type Profile = Pick<ComputedProfile, 'flavor' | 'confidence' | 'textures' | 'behaviour' | 'behaviourKnown' | 'cuisines'>;

export interface RankResult {
  score: number;
  fit: FitLabel;
  confidence: ConfidenceLabel;
  components: Record<string, number>;
  reasons: RankedReason[];
  tradeOff: string | null;
}

// ─── shared helpers ─────────────────────────────────────────────────────────

/**
 * How well a flavour vector (0..1 intensity per dimension) suits the person.
 * Liked dimensions add, disliked dimensions subtract, unknown ones count for nothing.
 * Returns 0..1 and the dimensions that drove the result.
 */
export function flavourAffinity(
  vector: Partial<Record<FlavorDim, number>>,
  p: Profile
): { score: number; drivers: { dim: FlavorDim; effect: number }[]; known: number } {
  let num = 0;
  let den = 0;
  let known = 0;
  const drivers: { dim: FlavorDim; effect: number }[] = [];
  for (const d of FLAVOR_DIMS) {
    const intensity = vector[d] ?? 0;
    if (intensity <= 0) continue;
    den += intensity;
    const c = p.confidence[d] ?? 0;
    if (c <= 0) continue;
    known += intensity;
    const pref = (p.flavor[d] - 50) / 50; // -1..1
    const effect = intensity * pref * c;
    num += effect;
    drivers.push({ dim: d, effect });
  }
  drivers.sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect));
  const raw = den > 0 ? num / den : 0; // -1..1
  return { score: Math.max(0, Math.min(1, 0.5 + raw * 0.75)), drivers, known: den > 0 ? known / den : 0 };
}

function label(score: number, confidence: ConfidenceLabel): FitLabel {
  let fit: FitLabel =
    score >= FIT_THRESHOLDS.strong ? 'Strong fit' : score >= FIT_THRESHOLDS.good ? 'Good fit' : score >= FIT_THRESHOLDS.promising ? 'Promising' : 'Worth a look';
  // Weak evidence can only support "promising".
  if (confidence === 'low' && (fit === 'Strong fit' || fit === 'Good fit')) fit = 'Promising';
  return fit;
}

function confidenceLabel(completeness: number): ConfidenceLabel {
  return completeness >= 0.7 ? 'high' : completeness >= 0.45 ? 'medium' : 'low';
}

// ─── venues ─────────────────────────────────────────────────────────────────

export interface VenueCandidate {
  id: string;
  name: string;
  cuisine: string | null;
  priceLevel: number | null;
  distanceKm: number | null;
  openStatus: 'open' | 'closed' | 'unknown';
  /** 0 casual … 100 formal; null when unknown */
  formality: number | null;
  tags: string[];
}

export interface VenueContext {
  budgetPerPerson?: number | null;
  occasion?: string | null;
  timeLabel?: string | null;
}

const OCCASION_TAGS: Record<string, string[]> = {
  date: ['intimate', 'romantic', 'wine', 'formal'],
  friends: ['lively', 'sharing', 'buzzy', 'casual'],
  family: ['casual', 'family', 'generous'],
  business: ['formal', 'quiet', 'refined'],
  solo: ['counter', 'casual', 'quick'],
  celebration: ['formal', 'tasting', 'refined', 'wine'],
};

export function rankVenue(v: VenueCandidate, p: Profile, ctx: VenueContext): RankResult {
  const c: Record<keyof typeof VENUE_WEIGHTS, number> = {
    cuisine: 0.5, style: 0.5, occasion: 0.5, location: 0.5, budget: 0.5, availability: 0.5, flavourFit: 0.5,
  };
  let knownParts = 0;
  const reasons: RankedReason[] = [];
  const cuisineName = v.cuisine ? cuisineLabel(v.cuisine) : null;

  if (v.cuisine && p.cuisines[v.cuisine] !== undefined) {
    c.cuisine = p.cuisines[v.cuisine] / 100;
    knownParts++;
  } else if (v.cuisine) {
    c.cuisine = 0.5;
    knownParts += 0.5;
  }

  if (v.formality !== null && p.behaviourKnown.finingDiningAffinity) {
    c.style = 1 - Math.abs(v.formality - p.behaviour.finingDiningAffinity) / 100;
    knownParts++;
  }

  if (ctx.occasion && OCCASION_TAGS[ctx.occasion]) {
    const want = OCCASION_TAGS[ctx.occasion];
    const hits = v.tags.filter((t) => want.includes(t)).length;
    c.occasion = v.tags.length ? Math.min(1, 0.35 + hits * 0.3) : 0.5;
    if (v.tags.length) knownParts++;
  }

  if (v.distanceKm !== null) {
    c.location = v.distanceKm <= 1 ? 1 : v.distanceKm <= 3 ? 0.8 : v.distanceKm <= 6 ? 0.6 : 0.35;
    knownParts++;
  }

  if (v.priceLevel && ctx.budgetPerPerson) {
    const typical = PRICE_LEVEL_EUR[v.priceLevel]?.typical ?? 60;
    c.budget = ctx.budgetPerPerson >= typical ? 1 : ctx.budgetPerPerson >= typical * 0.75 ? 0.5 : 0.1;
    knownParts++;
  }

  c.availability = v.openStatus === 'open' ? 1 : v.openStatus === 'unknown' ? 0.45 : 0;
  if (v.openStatus !== 'unknown') knownParts++;

  const prior = v.cuisine ? CUISINE_FLAVOR_PRIOR[v.cuisine] : undefined;
  let flavourDrivers: { dim: FlavorDim; effect: number }[] = [];
  if (prior) {
    const fa = flavourAffinity(prior, p);
    c.flavourFit = fa.score;
    flavourDrivers = fa.drivers;
    knownParts += fa.known;
  }

  let score = 0;
  for (const [k, w] of Object.entries(VENUE_WEIGHTS)) score += w * c[k as keyof typeof c];
  const completeness = knownParts / 7;
  const confidence = confidenceLabel(completeness);

  // Reasons, strongest positive contribution first.
  const contrib = (Object.keys(VENUE_WEIGHTS) as (keyof typeof VENUE_WEIGHTS)[])
    .map((k) => ({ k, v: VENUE_WEIGHTS[k] * (c[k] - 0.5) }))
    .sort((a, b) => b.v - a.v);
  for (const { k, v: val } of contrib) {
    if (val <= 0.005) continue;
    const text = venueReasonText(k, v, p, ctx, flavourDrivers, cuisineName);
    if (text) reasons.push({ text, component: k, weight: Math.round(val * 1000) / 1000 });
    if (reasons.length >= 3) break;
  }
  const worst = contrib[contrib.length - 1];
  const tradeOff = worst && c[worst.k] < 0.35 ? venueTradeOff(worst.k, v, ctx, flavourDrivers) : null;

  return { score: Math.round(score * 1000) / 1000, fit: label(score, confidence), confidence, components: c, reasons, tradeOff };
}

function venueReasonText(
  k: keyof typeof VENUE_WEIGHTS,
  v: VenueCandidate,
  p: Profile,
  ctx: VenueContext,
  drivers: { dim: FlavorDim; effect: number }[],
  cuisineName: string | null
): string | null {
  switch (k) {
    case 'cuisine':
      return cuisineName ? `${cuisineName} is one of the cuisines you ${p.cuisines[v.cuisine!] >= 75 ? 'love' : 'want to explore'}.` : null;
    case 'style':
      return v.formality !== null && v.formality >= 60 ? 'A more formal room, which suits how you like to dine.' : 'A relaxed, casual room, which suits how you like to eat.';
    case 'occasion':
      return ctx.occasion ? `Fits a ${ctx.occasion === 'date' ? 'dinner for two' : ctx.occasion} occasion.` : null;
    case 'location':
      return v.distanceKm !== null ? `${v.distanceKm < 1 ? 'Under 1 km' : `About ${v.distanceKm.toFixed(1)} km`} from the centre of your search.` : null;
    case 'budget':
      return v.priceLevel && ctx.budgetPerPerson ? `Typical prices (${PRICE_LEVEL_EUR[v.priceLevel]?.label}) fit your €${ctx.budgetPerPerson} a head.` : null;
    case 'availability':
      return `Listed as open${ctx.timeLabel ? ` ${ctx.timeLabel}` : ''}.`;
    case 'flavourFit': {
      const pos = drivers.filter((d) => d.effect > 0).slice(0, 2).map((d) => FLAVOR_LABEL[d.dim].toLowerCase());
      return pos.length && cuisineName ? `${cuisineName} cooking often leans on ${pos.join(' and ')}, which you rate highly.` : null;
    }
  }
}

function venueTradeOff(k: keyof typeof VENUE_WEIGHTS, v: VenueCandidate, ctx: VenueContext, drivers: { dim: FlavorDim; effect: number }[]): string | null {
  switch (k) {
    case 'budget':
      return v.priceLevel ? `Likely above your €${ctx.budgetPerPerson} budget (${PRICE_LEVEL_EUR[v.priceLevel]?.label}).` : null;
    case 'availability':
      return v.openStatus === 'unknown' ? 'Opening hours are not published. Check before you go.' : 'Not listed as open at that time.';
    case 'flavourFit': {
      const neg = drivers.filter((d) => d.effect < 0)[0];
      return neg ? `This style of cooking often features ${FLAVOR_LABEL[neg.dim].toLowerCase()}, which you are less keen on.` : null;
    }
    case 'style':
      return 'The setting may be more or less formal than you usually like.';
    case 'location':
      return 'Further from the centre of your search.';
    default:
      return null;
  }
}

// ─── dishes and recipes ─────────────────────────────────────────────────────

export interface DishCandidate {
  id: string;
  title: string;
  flavor: Partial<Record<FlavorDim, number>>;
  textures: string[];
  techniques: string[];
  moods: string[];
  totalMinutes: number | null;
  difficulty: 'low' | 'medium' | 'high' | null;
  /** 0..1 similarity to the closest recent dish (1 = identical) */
  similarity?: number;
}

export interface DishContext {
  mood?: string | null;
  maxMinutes?: number | null;
  skill?: 'beginner' | 'comfortable' | 'confident' | 'expert' | null;
}

const TECHNIQUE_FLAVOR: Record<string, Partial<Record<FlavorDim, number>>> = {
  grill: { smokeChar: 1 }, char: { smokeChar: 1 }, roast: { umami: 0.6, richness: 0.4, smokeChar: 0.3 },
  brown: { umami: 0.6, richness: 0.5 }, braise: { richness: 0.8, umami: 0.6 }, fry: { richness: 0.6, salt: 0.4 },
  raw: { mineralClean: 0.9 }, cure: { acidity: 0.6, salt: 0.5 }, pickle: { acidity: 0.9, fermentation: 0.3 },
  steam: { mineralClean: 0.8 }, poach: { mineralClean: 0.6 }, toast: { smokeChar: 0.4 }, bake: { richness: 0.4 },
  simmer: { umami: 0.5 }, sear: { smokeChar: 0.5, umami: 0.4 },
};

export function rankDish(d: DishCandidate, p: Profile, ctx: DishContext): RankResult {
  const c: Record<keyof typeof DISH_WEIGHTS, number> = { flavour: 0.5, texture: 0.5, preparation: 0.5, mood: 0.6, feasibility: 0.7, novelty: 1 };
  const fa = flavourAffinity(d.flavor, p);
  c.flavour = fa.score;

  const tex = d.textures.filter((t) => p.textures[t] !== undefined);
  if (tex.length) c.texture = tex.reduce((s, t) => s + p.textures[t] / 100, 0) / tex.length;

  const techVec: Partial<Record<FlavorDim, number>> = {};
  for (const t of d.techniques) for (const [dim, v] of Object.entries(TECHNIQUE_FLAVOR[t] ?? {})) techVec[dim as FlavorDim] = Math.max(techVec[dim as FlavorDim] ?? 0, v ?? 0);
  const techFa = flavourAffinity(techVec, p);
  if (Object.keys(techVec).length) c.preparation = techFa.score;

  // A dish's first mood is what it is mainly for; later moods are a looser fit.
  if (ctx.mood && ctx.mood !== 'surprise') c.mood = d.moods[0] === ctx.mood ? 1 : d.moods.includes(ctx.mood) ? 0.7 : 0.1;
  if (ctx.mood === 'surprise') c.mood = 0.6;

  if (ctx.maxMinutes && d.totalMinutes) c.feasibility = d.totalMinutes <= ctx.maxMinutes ? 1 : d.totalMinutes <= ctx.maxMinutes * 1.25 ? 0.45 : 0.05;
  if (ctx.skill === 'beginner' && d.difficulty === 'high') c.feasibility *= 0.5;

  c.novelty = d.similarity !== undefined ? Math.max(0, 1 - d.similarity) : 1;

  let score = 0;
  for (const [k, w] of Object.entries(DISH_WEIGHTS)) score += w * c[k as keyof typeof c];
  const confidence = confidenceLabel(fa.known * 0.7 + (tex.length ? 0.3 : 0.1));

  const reasons: RankedReason[] = [];
  const contrib = (Object.keys(DISH_WEIGHTS) as (keyof typeof DISH_WEIGHTS)[])
    .map((k) => ({ k, v: DISH_WEIGHTS[k] * (c[k] - 0.5) }))
    .sort((a, b) => b.v - a.v);
  for (const { k, v } of contrib) {
    if (v <= 0.005) continue;
    const text = dishReasonText(k, d, p, ctx, fa.drivers, techFa.drivers);
    if (text) reasons.push({ text, component: k, weight: Math.round(v * 1000) / 1000 });
    if (reasons.length >= 3) break;
  }
  const worst = contrib[contrib.length - 1];
  let tradeOff: string | null = null;
  if (worst && c[worst.k] < 0.4) {
    if (worst.k === 'flavour') {
      const neg = fa.drivers.find((x) => x.effect < 0);
      if (neg) tradeOff = `Features ${FLAVOR_LABEL[neg.dim].toLowerCase()}, which you are less keen on.`;
    } else if (worst.k === 'feasibility' && ctx.maxMinutes) tradeOff = `Takes about ${d.totalMinutes} minutes, longer than your ${ctx.maxMinutes}.`;
    else if (worst.k === 'novelty') tradeOff = 'Close to something you have had recently.';
    else if (worst.k === 'mood' && ctx.mood) tradeOff = `Not a classic “${ctx.mood}” dish.`;
  }
  return { score: Math.round(score * 1000) / 1000, fit: label(score, confidence), confidence, components: c, reasons, tradeOff };
}

function dishReasonText(
  k: keyof typeof DISH_WEIGHTS,
  d: DishCandidate,
  p: Profile,
  ctx: DishContext,
  drivers: { dim: FlavorDim; effect: number }[],
  techDrivers: { dim: FlavorDim; effect: number }[]
): string | null {
  switch (k) {
    case 'flavour': {
      const pos = drivers.filter((x) => x.effect > 0).slice(0, 2).map((x) => FLAVOR_LABEL[x.dim].toLowerCase());
      return pos.length ? `Built on ${pos.join(' and ')}, which you rate highly.` : null;
    }
    case 'texture': {
      const t = d.textures.filter((x) => (p.textures[x] ?? 50) >= 70)[0];
      return t ? `${t.charAt(0).toUpperCase() + t.slice(1)} texture, which you prefer.` : null;
    }
    case 'preparation': {
      const pos = techDrivers.find((x) => x.effect > 0);
      const tech = d.techniques[0];
      return pos && tech ? `${tech.charAt(0).toUpperCase() + tech.slice(1)}ing brings out ${FLAVOR_LABEL[pos.dim].toLowerCase()}.`.replace('eing', 'ing') : null;
    }
    case 'mood':
      return ctx.mood && ctx.mood !== 'surprise' ? `Matches a “${ctx.mood}” evening.` : null;
    case 'feasibility':
      return ctx.maxMinutes && d.totalMinutes ? `Ready in about ${d.totalMinutes} minutes.` : null;
    case 'novelty':
      return d.similarity !== undefined && d.similarity < 0.3 ? 'Different from what you have cooked recently.' : null;
  }
}
