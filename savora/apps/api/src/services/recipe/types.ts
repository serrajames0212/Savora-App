import type { FlavorDim } from '../taste/dimensions';

export interface RecipeIngredient {
  name: string;
  /** metric quantity for the recipe's servings; null for "to taste" */
  quantity: number | null;
  unit: string; // g | ml | tbsp | tsp | whole | slice | clove | pinch | bunch | ''
  note: string;
  optional?: boolean;
  /** main | sauce | garnish | to-serve */
  group?: string;
  /** word that must appear in the method (defaults to the last word of name) */
  key?: string;
  /** legacy display string kept for older screens */
  amount?: string;
}

export interface RecipeStep {
  step: number;
  instruction: string;
  technique: string;
  minutes?: number | null;
  cue?: string | null;
}

export interface RecipeFingerprintV2 {
  mood: string;
  mainIngredient: string;
  base: string;
  technique: string;
  cuisine: string;
  acid: string;
  aromatics: string;
  texture: string;
  style: string;
  // legacy fields kept so old screens and the original similarity test still work
  coreBase?: string;
  cuisineInspiration?: string;
  cookingMethod?: string;
  acidSource?: string;
  aromaticLayer?: string;
  textureElement?: string;
  dietaryType?: string;
}

export interface Recipe {
  title: string;
  description: string;
  inspiration: string;
  origin: 'traditional' | 'adaptation' | 'original';
  mood: string;
  moods: string[];
  cuisine: string;
  dietaryType: string;
  servings: number;
  ingredients: RecipeIngredient[];
  steps: RecipeStep[];
  prep: number;
  cook: number;
  total: number;
  difficulty: 'low' | 'medium' | 'high';
  equipment: string[];
  substitutions: { original: string; substitute: string; note?: string }[];
  plating: string;
  pairing: string;
  flavorVector: Partial<Record<FlavorDim, number>>;
  textures: string[];
  techniques: string[];
  sensoryCues: string[];
  fingerprint: RecipeFingerprintV2;
  /** library id when the recipe came from the offline library */
  libraryId?: string;
}

export const STAPLES = ['salt', 'black pepper', 'water'] as const;
