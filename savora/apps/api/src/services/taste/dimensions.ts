/**
 * Paliato taste engine — shared vocabulary.
 *
 * ONE internal scale: every preference score is 0..100 where 50 is neutral.
 * Confidence is separate (0..1). A dimension with confidence 0 is UNKNOWN,
 * whatever its score; it is never read as a strong preference.
 * Display converts with toDisplay() (0..10, one decimal).
 *
 * "Genome" is a metaphor for food preferences. Nothing here is biological.
 */

export const ENGINE_VERSION = 'taste-engine/1.0.0';

export const FLAVOR_DIMS = [
  'salt',
  'sweet',
  'bitter',
  'acidity',
  'heat',
  'aromaticSpice',
  'umami',
  'richness',
  'smokeChar',
  'fermentation',
  'mineralClean',
  'aromaticIntensity',
] as const;
export type FlavorDim = (typeof FLAVOR_DIMS)[number];

/** Prisma FlavorGenome column for each dimension (kept from the original schema). */
export const FLAVOR_COLUMN: Record<FlavorDim, string> = {
  salt: 'saltScore',
  sweet: 'sweetScore',
  bitter: 'bitterScore',
  acidity: 'acidityScore',
  heat: 'heatScore',
  aromaticSpice: 'aromaticSpiceScore',
  umami: 'umamiScore',
  richness: 'fatRichnessScore',
  smokeChar: 'smokeCharScore',
  fermentation: 'fermentationScore',
  mineralClean: 'mineralCleanScore',
  aromaticIntensity: 'aromaticIntensityScore',
};

export const FLAVOR_LABEL: Record<FlavorDim, string> = {
  salt: 'Salt',
  sweet: 'Sweetness',
  bitter: 'Bitterness',
  acidity: 'Acidity',
  heat: 'Chilli heat',
  aromaticSpice: 'Aromatic spice',
  umami: 'Umami',
  richness: 'Richness',
  smokeChar: 'Smoke & char',
  fermentation: 'Fermentation',
  mineralClean: 'Clean & mineral',
  aromaticIntensity: 'Aromatic intensity',
};

/** Plain-language description + familiar foods, used on the wheel and in explanations. */
export const FLAVOR_EXAMPLES: Record<FlavorDim, { plain: string; foods: string[] }> = {
  salt: { plain: 'savoury saltiness', foods: ['salted crisps', 'capers', 'prosciutto'] },
  sweet: { plain: 'sweetness in savoury and sweet food', foods: ['caramelised onions', 'honey glaze', 'ripe mango'] },
  bitter: { plain: 'pleasant bitterness', foods: ['espresso', 'radicchio', 'dark chocolate'] },
  acidity: { plain: 'sharp, bright acidity', foods: ['lemon on fried fish', 'pickles', 'seasoned sushi rice'] },
  heat: { plain: 'chilli heat', foods: ['fresh chilli', 'nduja', 'Sichuan chilli oil'] },
  aromaticSpice: { plain: 'warm spices without heat', foods: ['cardamom', 'cinnamon', 'cumin'] },
  umami: { plain: 'deep savouriness', foods: ['aged parmesan', 'miso', 'roasted mushrooms'] },
  richness: { plain: 'butter, cream and fat', foods: ['beurre blanc', 'braised short rib', 'burrata'] },
  smokeChar: { plain: 'smoke and charred edges', foods: ['grilled aubergine', 'barbecue', 'charred corn'] },
  fermentation: { plain: 'funky, fermented depth', foods: ['kimchi', 'blue cheese', 'sourdough'] },
  mineralClean: { plain: 'clean, light, mineral flavours', foods: ['oysters', 'crudo', 'clear broth'] },
  aromaticIntensity: { plain: 'big fresh herbs and aromatics', foods: ['Thai basil', 'lemongrass', 'salsa verde'] },
};

export const TEXTURES = ['crisp', 'silky', 'chewy', 'crunchy', 'tender', 'creamy'] as const;
export type Texture = (typeof TEXTURES)[number];

/** Behavioural axes (0..100) used for the Culinary Identity Genome. */
export const BEHAVIOUR_AXES = [
  'adventurousness',
  'comfortVsNovelty', // 0 = comfort, 100 = novelty
  'luxuryVsRustic', // 0 = rustic, 100 = refined
  'complexityTolerance',
  'socialVsSolitary', // 0 = solitary, 100 = social
  'ritualVsSpontaneity', // 0 = spontaneous, 100 = ritual
  'finingDiningAffinity', // 0 = casual, 100 = formal
] as const;
export type BehaviourAxis = (typeof BEHAVIOUR_AXES)[number];

export const clamp = (n: number, lo = 0, hi = 100): number => Math.max(lo, Math.min(hi, n));
export const toDisplay = (score: number): number => Math.round(clamp(score)) / 10;
export const round1 = (n: number): number => Math.round(n * 10) / 10;

export type ScoreMap<K extends string> = Record<K, number>;
export type ConfidenceMap<K extends string> = Record<K, number>;

export function emptyFlavor(): { scores: ScoreMap<FlavorDim>; confidence: ConfidenceMap<FlavorDim> } {
  const scores = {} as ScoreMap<FlavorDim>;
  const confidence = {} as ConfidenceMap<FlavorDim>;
  for (const d of FLAVOR_DIMS) {
    scores[d] = 50;
    confidence[d] = 0;
  }
  return { scores, confidence };
}

/** Cuisine slugs used across onboarding, venues and recipes. */
export const CUISINES = [
  'italian', 'french', 'japanese', 'chinese', 'korean', 'thai', 'vietnamese', 'indian',
  'middle-eastern', 'lebanese', 'turkish', 'greek', 'spanish', 'mexican', 'peruvian',
  'mediterranean', 'british', 'american', 'nordic', 'north-african', 'ethiopian', 'seafood',
  'steakhouse', 'vegetarian',
] as const;

export function cuisineLabel(slug: string): string {
  const map: Record<string, string> = {
    'middle-eastern': 'Middle Eastern',
    'north-african': 'North African',
  };
  return map[slug] ?? slug.charAt(0).toUpperCase() + slug.slice(1);
}

export function normaliseCuisine(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const s = raw.toLowerCase().replace(/_restaurant$/, '').replace(/_/g, '-').trim();
  const alias: Record<string, string> = {
    sushi: 'japanese', ramen: 'japanese', izakaya: 'japanese',
    pizza: 'italian', trattoria: 'italian', pasta: 'italian',
    bistro: 'french', brasserie: 'french',
    tapas: 'spanish', taqueria: 'mexican',
    'steak-house': 'steakhouse', grill: 'steakhouse', barbecue: 'steakhouse',
    'sea-food': 'seafood', fish: 'seafood',
    mezze: 'lebanese', levantine: 'middle-eastern',
    vegan: 'vegetarian', 'plant-based': 'vegetarian',
    moroccan: 'north-african', provencal: 'french', 'monegasque': 'mediterranean',
    'ligurian': 'italian', 'nicoise': 'french',
  };
  if (alias[s]) return alias[s];
  if ((CUISINES as readonly string[]).includes(s)) return s;
  return s || null;
}

/**
 * Typical flavour emphasis for a cuisine or venue style (0..1 per dimension).
 * Used as weak, explicit prior for venues where no menu is available.
 * It describes tendencies, never what a specific restaurant serves.
 */
export const CUISINE_FLAVOR_PRIOR: Record<string, Partial<Record<FlavorDim, number>>> = {
  italian: { umami: 0.6, acidity: 0.4, richness: 0.5, aromaticIntensity: 0.4 },
  french: { richness: 0.8, umami: 0.5, acidity: 0.3 },
  japanese: { umami: 0.8, mineralClean: 0.7, acidity: 0.5, fermentation: 0.5, salt: 0.5 },
  chinese: { umami: 0.7, heat: 0.4, aromaticSpice: 0.5, fermentation: 0.4, salt: 0.5 },
  korean: { fermentation: 0.8, heat: 0.6, umami: 0.6, smokeChar: 0.5 },
  thai: { heat: 0.7, acidity: 0.7, aromaticIntensity: 0.9, sweet: 0.4 },
  vietnamese: { aromaticIntensity: 0.8, acidity: 0.6, mineralClean: 0.6 },
  indian: { aromaticSpice: 0.9, heat: 0.6, richness: 0.6 },
  'middle-eastern': { aromaticSpice: 0.7, smokeChar: 0.6, acidity: 0.5 },
  lebanese: { acidity: 0.6, aromaticIntensity: 0.6, smokeChar: 0.5, aromaticSpice: 0.4 },
  turkish: { smokeChar: 0.7, aromaticSpice: 0.6, richness: 0.4 },
  greek: { acidity: 0.6, salt: 0.5, smokeChar: 0.4, mineralClean: 0.4 },
  spanish: { smokeChar: 0.5, salt: 0.6, umami: 0.5, richness: 0.4 },
  mexican: { heat: 0.7, acidity: 0.6, smokeChar: 0.5, aromaticIntensity: 0.6 },
  peruvian: { acidity: 0.8, heat: 0.5, mineralClean: 0.6 },
  mediterranean: { acidity: 0.5, mineralClean: 0.5, aromaticIntensity: 0.5, smokeChar: 0.3 },
  british: { richness: 0.6, salt: 0.5, umami: 0.4 },
  american: { richness: 0.6, smokeChar: 0.5, sweet: 0.4, salt: 0.5 },
  nordic: { fermentation: 0.5, mineralClean: 0.7, acidity: 0.5 },
  'north-african': { aromaticSpice: 0.8, sweet: 0.4, smokeChar: 0.4 },
  ethiopian: { aromaticSpice: 0.8, heat: 0.6, fermentation: 0.5 },
  seafood: { mineralClean: 0.8, acidity: 0.6, salt: 0.5 },
  steakhouse: { smokeChar: 0.9, richness: 0.7, umami: 0.7, salt: 0.5 },
  vegetarian: { mineralClean: 0.5, aromaticIntensity: 0.5, acidity: 0.4 },
};
