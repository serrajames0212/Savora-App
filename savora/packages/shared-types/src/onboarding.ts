/**
 * Onboarding catalogue — the single source for questions shown in the app and
 * for the deterministic mapping in the API taste engine. Changing an item here
 * changes both. Bump ONBOARDING_VERSION when the mapping changes.
 */

export const ONBOARDING_VERSION = 2;

export type FoodReaction = 'love' | 'like' | 'meh' | 'dislike' | 'untried';
export type ContrastAnswer = 'a' | 'b' | 'both' | 'depends' | 'untried';

export type FlavorDimId =
  | 'salt' | 'sweet' | 'bitter' | 'acidity' | 'heat' | 'aromaticSpice'
  | 'umami' | 'richness' | 'smokeChar' | 'fermentation' | 'mineralClean' | 'aromaticIntensity';

export interface FoodItem {
  id: string;
  label: string;
  hint?: string;
  /** How strongly a reaction to this food tells us about each dimension (0..1). */
  signals: Partial<Record<FlavorDimId, number>>;
}

/** Recognisable foods. People react to food more reliably than to abstract terms. */
export const FOOD_ITEMS: FoodItem[] = [
  { id: 'lemon_fish', label: 'A squeeze of lemon on fried fish', signals: { acidity: 1, mineralClean: 0.2 } },
  { id: 'pickles', label: 'Sharp pickles and pickled shallots', signals: { acidity: 0.8, fermentation: 0.4, salt: 0.3 } },
  { id: 'sushi_rice', label: 'Seasoned sushi rice with raw tuna', signals: { acidity: 0.5, umami: 0.6, mineralClean: 0.6 } },
  { id: 'parmesan', label: 'Aged parmesan', signals: { umami: 1, salt: 0.6 } },
  { id: 'mushrooms', label: 'Deeply roasted mushrooms', signals: { umami: 0.8, smokeChar: 0.3 } },
  { id: 'charred_aubergine', label: 'Charred aubergine, smoky baba ganoush', signals: { smokeChar: 1, bitter: 0.2 } },
  { id: 'glazed_ribs', label: 'Sticky, sweet-glazed ribs', signals: { sweet: 0.9, smokeChar: 0.4, richness: 0.5 } },
  { id: 'hot_curry', label: 'A properly hot curry', hint: 'chilli heat', signals: { heat: 1, aromaticSpice: 0.3 } },
  { id: 'cardamom_bun', label: 'Cardamom or cinnamon buns', hint: 'warm spice, no chilli', signals: { aromaticSpice: 1, sweet: 0.4 } },
  { id: 'espresso', label: 'Espresso or very dark chocolate', signals: { bitter: 1 } },
  { id: 'kimchi', label: 'Kimchi or sauerkraut', signals: { fermentation: 1, acidity: 0.4, heat: 0.2 } },
  { id: 'oysters', label: 'Oysters or fish crudo', signals: { mineralClean: 1, salt: 0.4, acidity: 0.3 } },
  { id: 'butter_steak', label: 'Butter-basted steak', signals: { richness: 1, umami: 0.5, smokeChar: 0.3 } },
  { id: 'thai_herbs', label: 'Thai basil, mint and lemongrass', signals: { aromaticIntensity: 1, acidity: 0.2 } },
  { id: 'fries', label: 'Well-salted fries', signals: { salt: 1, richness: 0.3 } },
  { id: 'creme_brulee', label: 'Crème brûlée', signals: { sweet: 0.9, richness: 0.6 } },
  { id: 'clear_broth', label: 'A clear, delicate broth', signals: { mineralClean: 0.8, umami: 0.4 } },
  { id: 'blue_cheese', label: 'Blue cheese', signals: { fermentation: 0.8, salt: 0.5, richness: 0.5 } },
];

export interface ContrastItem {
  id: string;
  question: string;
  a: { label: string; dims?: FlavorDimId[]; texture?: string };
  b: { label: string; dims?: FlavorDimId[]; texture?: string };
}

/** Either/or questions. "Both", "depends" and "haven't tried" are always offered. */
export const CONTRASTS: ContrastItem[] = [
  { id: 'crisp_silky', question: 'Which texture wins?', a: { label: 'Crispy', texture: 'crisp' }, b: { label: 'Silky', texture: 'silky' } },
  { id: 'citrus_butter', question: 'To finish a piece of fish…', a: { label: 'Citrus', dims: ['acidity'] }, b: { label: 'Rich butter', dims: ['richness'] } },
  { id: 'smoky_clean', question: 'On the grill or kept pure?', a: { label: 'Smoky and charred', dims: ['smokeChar'] }, b: { label: 'Clean and fresh', dims: ['mineralClean'] } },
  { id: 'spice_heat', question: 'Which warmth do you want?', a: { label: 'Fragrant spice (cardamom, cumin)', dims: ['aromaticSpice'] }, b: { label: 'Chilli heat', dims: ['heat'] } },
  { id: 'crunch_tender', question: 'Vegetables done how?', a: { label: 'Crunchy and raw', texture: 'crunchy' }, b: { label: 'Slow-cooked and tender', texture: 'tender' } },
];

export const DIETARY_CHOICES = [
  'vegetarian', 'vegan', 'pescatarian', 'halal', 'kosher', 'no-pork', 'no-alcohol',
] as const;

/** Strict exclusions. Treated as hard constraints everywhere. */
export const ALLERGY_CHOICES = [
  'gluten', 'dairy', 'egg', 'peanut', 'tree-nut', 'sesame', 'soy', 'fish', 'shellfish', 'mustard', 'celery',
] as const;

export const CUISINE_CHOICES: { slug: string; label: string }[] = [
  { slug: 'italian', label: 'Italian' }, { slug: 'french', label: 'French' },
  { slug: 'japanese', label: 'Japanese' }, { slug: 'chinese', label: 'Chinese' },
  { slug: 'korean', label: 'Korean' }, { slug: 'thai', label: 'Thai' },
  { slug: 'vietnamese', label: 'Vietnamese' }, { slug: 'indian', label: 'Indian' },
  { slug: 'lebanese', label: 'Lebanese' }, { slug: 'turkish', label: 'Turkish' },
  { slug: 'greek', label: 'Greek' }, { slug: 'spanish', label: 'Spanish' },
  { slug: 'mexican', label: 'Mexican' }, { slug: 'peruvian', label: 'Peruvian' },
  { slug: 'north-african', label: 'North African' }, { slug: 'ethiopian', label: 'Ethiopian' },
  { slug: 'nordic', label: 'Nordic' }, { slug: 'british', label: 'British' },
  { slug: 'american', label: 'American' }, { slug: 'seafood', label: 'Seafood' },
  { slug: 'steakhouse', label: 'Grill & steak' },
];

export interface StyleAnswers {
  adventurousness?: 'familiar' | 'one-new-thing' | 'adventurous' | null;
  refinement?: 'rustic' | 'both' | 'refined' | null;
  complexity?: 'simple' | 'balanced' | 'layered' | null;
  social?: 'solo' | 'small' | 'big' | null;
  ritual?: 'ritual' | 'both' | 'spontaneous' | null;
  pace?: 'quick' | 'lingering' | null;
  atmosphere?: string[];
}

export interface CookingAnswers {
  confidence?: 'beginner' | 'comfortable' | 'confident' | 'expert' | null;
  weeknightMinutes?: number | null;
}

export interface OnboardingAnswers {
  version: number;
  allergies: string[];
  allergiesNone: boolean;
  dietary: string[];
  dietaryNone: boolean;
  dislikes: string[];
  cuisinesLoved: string[];
  cuisinesCurious: string[];
  foods: Record<string, FoodReaction>;
  contrasts: Record<string, ContrastAnswer>;
  cooking: CookingAnswers;
  style: StyleAnswers;
  /** Optional detailed adjustment, 0..100 per dimension. Only set values count. */
  fineTune?: Partial<Record<FlavorDimId, number>>;
}

export const EMPTY_ANSWERS: OnboardingAnswers = {
  version: ONBOARDING_VERSION,
  allergies: [],
  allergiesNone: false,
  dietary: [],
  dietaryNone: false,
  dislikes: [],
  cuisinesLoved: [],
  cuisinesCurious: [],
  foods: {},
  contrasts: {},
  cooking: {},
  style: {},
};

/** Minimum answers needed before a profile is considered usable. */
export function onboardingIsSufficient(a: OnboardingAnswers): { ok: boolean; missing: string[] } {
  const missing: string[] = [];
  if (!a.allergiesNone && a.allergies.length === 0) missing.push('allergies');
  if (!a.dietaryNone && a.dietary.length === 0) missing.push('dietary');
  const reacted = Object.values(a.foods).filter((r) => r !== 'untried').length;
  if (reacted < 5) missing.push('foods');
  return { ok: missing.length === 0, missing };
}
