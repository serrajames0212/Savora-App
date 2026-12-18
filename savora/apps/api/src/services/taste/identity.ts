/**
 * Culinary Identity taxonomy. A small, documented set based on meaningful
 * differences in how people like to eat. Assignment is nearest-prototype over
 * behaviour axes plus a few flavour cues, weighted by what we actually know.
 */
import type { BehaviourAxis, FlavorDim } from './dimensions';

export interface IdentityPrototype {
  slug: string;
  title: string;
  portrait: string;
  traits: string[];
  settings: string[];
  behaviour: Partial<Record<BehaviourAxis, number>>;
  flavor: Partial<Record<FlavorDim, number>>;
}

export const IDENTITIES: IdentityPrototype[] = [
  {
    slug: 'curious-traditionalist',
    title: 'The Curious Traditionalist',
    portrait: 'You trust a dish you know, then look for the one thing that makes it new: a different technique, a sharper garnish, a better ingredient.',
    traits: ['Loyal to classics', 'Open to one new idea at a time', 'Notices technique'],
    settings: ['Neighbourhood bistros', 'Family-run trattorias', 'Places with a short, confident menu'],
    behaviour: { adventurousness: 55, comfortVsNovelty: 45, complexityTolerance: 55, luxuryVsRustic: 50 },
    flavor: {},
  },
  {
    slug: 'restless-explorer',
    title: 'The Restless Explorer',
    portrait: 'You order the thing you cannot pronounce. New cuisines and unfamiliar ingredients are the point of eating out.',
    traits: ['Seeks unfamiliar cuisines', 'Comfortable with complexity', 'Remembers discoveries'],
    settings: ['Market stalls and night markets', 'Tasting counters', 'Regional specialists'],
    behaviour: { adventurousness: 90, comfortVsNovelty: 88, complexityTolerance: 75 },
    flavor: {},
  },
  {
    slug: 'comfort-keeper',
    title: 'The Comfort Keeper',
    portrait: 'Food is how you look after yourself and others. You value warmth, generosity and dishes that taste the way they should.',
    traits: ['Values familiarity', 'Generous portions', 'Rituals around food'],
    settings: ['Cosy local favourites', 'Sunday-lunch places', 'Home kitchens'],
    behaviour: { adventurousness: 22, comfortVsNovelty: 20, luxuryVsRustic: 28, ritualVsSpontaneity: 72 },
    flavor: { richness: 70 },
  },
  {
    slug: 'quiet-connoisseur',
    title: 'The Quiet Connoisseur',
    portrait: 'You notice precision: the seasoning, the temperature, the restraint. A refined room and a considered plate suit you.',
    traits: ['Appreciates precision', 'Prefers refined settings', 'Enjoys layered dishes'],
    settings: ['Chef-led dining rooms', 'Tasting menus', 'Calm, well-run restaurants'],
    behaviour: { luxuryVsRustic: 85, finingDiningAffinity: 82, complexityTolerance: 78, socialVsSolitary: 40 },
    flavor: { umami: 70 },
  },
  {
    slug: 'market-cook',
    title: 'The Market Cook',
    portrait: 'You like food that tastes of its ingredients. Bright acidity, clean flavours and good produce beat heavy sauces.',
    traits: ['Ingredient-led', 'Likes bright, clean flavours', 'Prefers simple preparation'],
    settings: ['Casual places with good produce', 'Seafood counters', 'Seasonal menus'],
    behaviour: { luxuryVsRustic: 38, complexityTolerance: 38, finingDiningAffinity: 25 },
    flavor: { acidity: 78, mineralClean: 75, richness: 40 },
  },
  {
    slug: 'bold-feaster',
    title: 'The Bold Feaster',
    portrait: 'You want flavour turned up: smoke, char, spice and richness, ideally shared across a crowded table.',
    traits: ['Loves big flavours', 'Social eater', 'Drawn to fire and spice'],
    settings: ['Grills and barbecue', 'Lively sharing restaurants', 'Street food'],
    behaviour: { adventurousness: 70, socialVsSolitary: 78 },
    flavor: { smokeChar: 80, richness: 72, aromaticSpice: 70 },
  },
  {
    slug: 'slow-host',
    title: 'The Slow Host',
    portrait: 'For you a meal is an occasion. Slow-cooked food, long tables and a dish that took time to make.',
    traits: ['Enjoys long meals', 'Slow-cooked depth', 'Food as hospitality'],
    settings: ['Long-lunch restaurants', 'Places that braise and roast', 'Dinner at home with friends'],
    behaviour: { ritualVsSpontaneity: 82, socialVsSolitary: 80, complexityTolerance: 60 },
    flavor: { richness: 72, umami: 72 },
  },
];

export interface IdentityInput {
  behaviour: Record<BehaviourAxis, number>;
  behaviourKnown: Record<BehaviourAxis, boolean>;
  flavor: Record<FlavorDim, number>;
  flavorConfidence: Record<FlavorDim, number>;
}

export interface IdentityResult {
  primary: IdentityPrototype;
  secondary: IdentityPrototype | null;
  distances: { slug: string; distance: number }[];
}

/** Weighted distance; unknown axes contribute nothing (they cannot argue for an identity). */
function distance(p: IdentityPrototype, x: IdentityInput): number {
  let num = 0;
  let den = 0;
  for (const [ax, target] of Object.entries(p.behaviour) as [BehaviourAxis, number][]) {
    if (!x.behaviourKnown[ax]) continue;
    num += (x.behaviour[ax] - target) ** 2;
    den += 1;
  }
  for (const [d, target] of Object.entries(p.flavor) as [FlavorDim, number][]) {
    const c = x.flavorConfidence[d] ?? 0;
    if (c <= 0) continue;
    num += c * (x.flavor[d] - target) ** 2;
    den += c;
  }
  // Prototypes with nothing we can compare are least likely.
  return den === 0 ? 100 : Math.sqrt(num / den);
}

/** Secondary influence only when it is nearly as close as the primary. */
const SECONDARY_MARGIN = 1.15;

export function assignIdentity(x: IdentityInput): IdentityResult {
  const distances = IDENTITIES.map((p) => ({ slug: p.slug, distance: distance(p, x) })).sort(
    (a, b) => a.distance - b.distance || a.slug.localeCompare(b.slug)
  );
  const primary = IDENTITIES.find((p) => p.slug === distances[0].slug)!;
  const second = distances[1];
  const secondary =
    second && second.distance < 100 && second.distance <= distances[0].distance * SECONDARY_MARGIN
      ? IDENTITIES.find((p) => p.slug === second.slug)!
      : null;
  return { primary, secondary, distances };
}

export const identityBySlug = (slug: string | null | undefined): IdentityPrototype | null =>
  IDENTITIES.find((p) => p.slug === slug) ?? null;
