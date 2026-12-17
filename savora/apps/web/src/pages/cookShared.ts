export const MOODS = [
  { id: 'comfort', label: 'Comfort', line: 'Warm, generous, familiar.' },
  { id: 'bold', label: 'Bold', line: 'Big flavours, char, spice and contrast.' },
  { id: 'deep', label: 'Deep', line: 'Slow, savoury, layered.' },
  { id: 'ritual', label: 'Ritual', line: 'A dish worth taking your time over.' },
  { id: 'light', label: 'Light', line: 'Bright, clean, fresh.' },
  { id: 'surprise', label: 'Surprise', line: 'Something you would not have picked.' },
] as const;

export interface RecipeIngredient { name: string; quantity: number | null; unit: string; note?: string; optional?: boolean; group?: string; amount?: string }
export interface RecipeStep { step: number; instruction: string; technique?: string; minutes?: number; cue?: string }
export interface RecipeView {
  id: string;
  title: string;
  description: string;
  mood: string;
  cuisineInspiration: string;
  dietaryType: string;
  servings: number;
  ingredients: RecipeIngredient[];
  steps: RecipeStep[];
  cookingTime: { prep: number; cook: number; total: number };
  difficulty: string;
  equipment: string[];
  substitutions: { original: string; substitute: string; note?: string }[];
  sensoryCues: string[];
  platingSuggestion: string;
  pairingSuggestion: string;
  whyThisFits: string;
  inspiration: string | null;
  origin: string | null;
  rank: { fit: string; confidence: string; reasons: { text: string }[]; tradeOff: string | null } | null;
  pantry: { coverage: number; have: string[]; missingEssential: string[]; missingOptional: string[] } | null;
  source: string;
  provider: string;
  createdAt: string;
  saved?: boolean;
}

export function scaleQty(q: number | null, from: number, to: number): number | null {
  if (q === null) return null;
  const v = (q * to) / from;
  return v >= 10 ? Math.round(v) : Math.round(v * 10) / 10;
}

export function fmtIngredient(i: RecipeIngredient, from: number, to: number): string {
  const q = scaleQty(i.quantity, from, to);
  if (q === null) return `${i.name}${i.note ? `, ${i.note}` : ''} (to taste)`;
  const unit = i.unit && i.unit !== 'whole' ? ` ${i.unit}` : '';
  return `${q}${unit} ${i.name}${i.note ? `, ${i.note}` : ''}`;
}
