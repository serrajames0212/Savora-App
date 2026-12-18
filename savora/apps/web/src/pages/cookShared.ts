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

const FRACTIONS: [number, string][] = [[0.25, '¼'], [0.33, '⅓'], [0.5, '½'], [0.67, '⅔'], [0.75, '¾']];
const PLURAL: Record<string, string> = { clove: 'cloves', slice: 'slices', sprig: 'sprigs', pinch: 'pinches' };

/** Kitchen-friendly amount: ½ instead of 0.5, 1.5 litres instead of 1500 ml, plural count units. */
export function fmtAmount(q: number, unit: string): string {
  if (unit === 'ml' && q >= 1000) return `${Math.round(q / 100) / 10} ${q === 1000 ? 'litre' : 'litres'}`;
  if (unit === 'g' && q >= 1000) return `${Math.round(q / 100) / 10} kg`;
  let n = String(q);
  if (!['g', 'ml'].includes(unit)) {
    const whole = Math.floor(q);
    const frac = FRACTIONS.find(([f]) => Math.abs(q - whole - f) < 0.04);
    if (frac) n = `${whole ? whole : ''}${frac[1]}`;
  }
  const u = !unit || unit === 'whole' ? '' : ` ${q > 1 && PLURAL[unit] ? PLURAL[unit] : unit}`;
  return `${n}${u}`;
}

export function fmtIngredient(i: RecipeIngredient, from: number, to: number): string {
  const q = scaleQty(i.quantity, from, to);
  if (q === null) return `${i.name}${i.note ? `, ${i.note}` : ''} (to taste)`;
  return `${fmtAmount(q, i.unit)} ${i.name}${i.note ? `, ${i.note}` : ''}`;
}
