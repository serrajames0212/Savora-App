/**
 * Pantry matching, scaling and shopping arithmetic. Pure functions, tested.
 */
import { normaliseToken } from './novelty';
import { STAPLES, type Recipe, type RecipeIngredient } from './types';

export interface PantryItem {
  name: string;
  quantity?: number | null;
  unit?: string | null;
}

const PANTRY_SYNONYM: Record<string, string> = {
  zucchini: 'courgette', eggplant: 'aubergine', cilantro: 'coriander', scallion: 'spring onion',
  sourdough: 'bread', baguette: 'bread', loaf: 'bread', ciabatta: 'bread', toast: 'bread',
  'evoo': 'olive oil',
};

function tokens(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .split(/[^a-zà-ÿ]+/)
    .filter(Boolean)
    .map((t) => PANTRY_SYNONYM[t] ?? normaliseToken(t));
}

/** The noun that identifies an ingredient ("chopped tomatoes" → "tomato"). */
export function headNoun(name: string): string {
  const t = tokens(name);
  return t[t.length - 1] ?? '';
}

/** True when a pantry item covers a recipe ingredient. */
export function pantryCovers(pantry: PantryItem[], ing: Pick<RecipeIngredient, 'name'>): PantryItem | null {
  const ingTokens = tokens(ing.name);
  const head = ingTokens[ingTokens.length - 1];
  for (const p of pantry) {
    const pt = tokens(p.name);
    const phead = pt[pt.length - 1];
    if (!phead) continue;
    // exact head match, or multi-word pantry item fully contained (e.g. "olive oil")
    if (phead === head && (pt.length === 1 || pt.every((x) => ingTokens.includes(x)))) return p;
    if (pt.length > 1 && pt.join(' ') === ingTokens.join(' ')) return p;
  }
  return null;
}

export const isStaple = (name: string): boolean => (STAPLES as readonly string[]).includes(name.toLowerCase());

export interface PantryFit {
  coverage: number; // 0..1 of required, non-staple ingredients covered
  have: string[];
  missingEssential: string[];
  missingOptional: string[];
}

export function pantryFit(recipe: Pick<Recipe, 'ingredients'>, pantry: PantryItem[], staplesAssumed = true): PantryFit {
  const have: string[] = [];
  const missingEssential: string[] = [];
  const missingOptional: string[] = [];
  let required = 0;
  let covered = 0;
  for (const ing of recipe.ingredients) {
    if (staplesAssumed && isStaple(ing.name)) continue;
    const ok = !!pantryCovers(pantry, ing);
    if (ing.optional) {
      (ok ? have : missingOptional).push(ing.name);
      continue;
    }
    required++;
    if (ok) {
      covered++;
      have.push(ing.name);
    } else missingEssential.push(ing.name);
  }
  return { coverage: required ? covered / required : 0, have, missingEssential, missingOptional };
}

/** Removes optional ingredients the person does not have (strict mode never adds). */
export function stripUnavailableOptionals(recipe: Recipe, pantry: PantryItem[], staplesAssumed = true): Recipe {
  const keep = recipe.ingredients.filter((i) => !i.optional || !!pantryCovers(pantry, i) || (staplesAssumed && isStaple(i.name)));
  const removed = recipe.ingredients.filter((i) => !keep.includes(i));
  if (!removed.length) return recipe;
  const mentions = (text: string, name: string) => new RegExp(`\\b${headNoun(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(text);
  return {
    ...recipe,
    ingredients: keep,
    // Say plainly where an optional ingredient was left out, so the method never refers to something missing.
    steps: recipe.steps.map((st) => {
      const gone = removed.filter((i) => mentions(st.instruction, i.name));
      return gone.length ? { ...st, instruction: `${st.instruction} (Leave out the ${gone.map((g) => g.name).join(' and ')}: optional, and not in your list.)` } : st;
    }),
    substitutions: recipe.substitutions.filter((x) => !removed.some((i) => mentions(x.original, i.name))),
  };
}

// ─── scaling and units ──────────────────────────────────────────────────────

const UNIT_BASE: Record<string, { base: 'g' | 'ml' | 'count'; factor: number }> = {
  g: { base: 'g', factor: 1 }, kg: { base: 'g', factor: 1000 },
  ml: { base: 'ml', factor: 1 }, l: { base: 'ml', factor: 1000 },
  tsp: { base: 'ml', factor: 5 }, tbsp: { base: 'ml', factor: 15 },
  whole: { base: 'count', factor: 1 }, '': { base: 'count', factor: 1 },
};

/** Units that are counts of a specific thing and must not be merged with each other. */
const DISCRETE = new Set(['clove', 'slice', 'sprig', 'leaf', 'pinch', 'bunch', 'tin']);

export function scaleQuantity(q: number | null, from: number, to: number): number | null {
  if (q === null || !from) return q;
  const v = (q * to) / from;
  return Math.round(v * 100) / 100;
}

export function scaleRecipe<T extends Pick<Recipe, 'ingredients' | 'servings'>>(r: T, servings: number): T {
  return {
    ...r,
    servings,
    ingredients: r.ingredients.map((i) => ({ ...i, quantity: scaleQuantity(i.quantity, r.servings, servings) })),
  };
}

export function unitKey(unit: string | null | undefined): string {
  const u = (unit ?? '').toLowerCase().trim();
  if (DISCRETE.has(u)) return `discrete:${u}`;
  return UNIT_BASE[u] ? UNIT_BASE[u].base : `other:${u}`;
}

export function toBase(q: number, unit: string | null | undefined): number {
  const u = (unit ?? '').toLowerCase().trim();
  return q * (UNIT_BASE[u]?.factor ?? 1);
}

/** Display a base quantity in a friendly unit. */
export function fromBase(q: number, key: string): { quantity: number; unit: string } {
  const r = (n: number) => Math.round(n * 100) / 100;
  if (key === 'g') return q >= 1000 ? { quantity: r(q / 1000), unit: 'kg' } : { quantity: r(q), unit: 'g' };
  if (key === 'ml') {
    if (q >= 1000) return { quantity: r(q / 1000), unit: 'l' };
    if (q < 15 && q % 5 === 0) return { quantity: r(q / 5), unit: 'tsp' };
    if (q < 60 && q % 15 === 0) return { quantity: r(q / 15), unit: 'tbsp' };
    return { quantity: r(q), unit: 'ml' };
  }
  if (key === 'count') return { quantity: r(q), unit: 'whole' };
  if (key.startsWith('discrete:')) return { quantity: r(q), unit: key.slice(9) };
  return { quantity: r(q), unit: key.replace(/^other:/, '') };
}

export interface ShoppingNeed {
  name: string;
  quantity: number | null;
  unit: string;
}

/**
 * Subtracts confirmed stock once. Compatible units are converted; incompatible
 * stock is ignored (we cannot know if 1 "bunch" covers 20 g).
 */
export function subtractStock(need: ShoppingNeed, stock: PantryItem[]): ShoppingNeed | null {
  const hit = pantryCovers(stock, need);
  if (!hit) return need;
  if (need.quantity === null) return null; // "to taste" and you have some
  if (hit.quantity === null || hit.quantity === undefined) return null; // stock confirmed without amount: assume enough
  if (unitKey(hit.unit) !== unitKey(need.unit)) return need;
  const remaining = toBase(need.quantity, need.unit) - toBase(hit.quantity, hit.unit);
  if (remaining <= 0) return null;
  const out = fromBase(remaining, unitKey(need.unit));
  return { name: need.name, ...out };
}

export interface ListLine {
  name: string;
  quantity: number | null;
  unit: string;
}

/** Combines an addition into existing lines; compatible units merge, others stay separate. */
export function mergeIntoList(existing: ListLine[], add: ListLine): { merged: boolean; index: number; line: ListLine } {
  const head = headNoun(add.name);
  const key = unitKey(add.unit);
  const idx = existing.findIndex((e) => headNoun(e.name) === head && unitKey(e.unit) === key);
  if (idx === -1) return { merged: false, index: -1, line: add };
  const e = existing[idx];
  if (e.quantity === null || add.quantity === null) return { merged: true, index: idx, line: { ...e, quantity: e.quantity ?? add.quantity } };
  const total = toBase(e.quantity, e.unit) + toBase(add.quantity, add.unit);
  return { merged: true, index: idx, line: { name: e.name, ...fromBase(total, key) } };
}

const AISLES: [string, RegExp][] = [
  ['Tins & jars', /^chopped tomatoes|coconut milk|^black beans|^butter beans|^chickpeas/],
  ['Spices', /^ground |cumin|paprika|cinnamon|cardamom|saffron|turmeric|chilli flakes|dried chilli|star anise|seeds$|black pepper|^salt$/],
  ['Fruit & veg', /courgette|aubergine|onion|garlic|tomatoes?$|lemon|lime|orange|pepper|chilli|cabbage|broccoli|squash|potato|carrot|leek|fennel|cucumber|cauliflower|mushroom|ginger|spinach|choi|bean(s)? green|herb|parsley|coriander|mint|basil|sage|thyme|shallot|spring onion|lettuce|rocket/],
  ['Meat & fish', /chicken|beef|steak|lamb|pork|bacon|fish|salmon|bass|cod|prawn|mussel|anchov|tuna/],
  ['Dairy & eggs', /egg|butter|cream|milk|yogurt|yoghurt|cheese|parmesan|pecorino|halloumi|feta|mozzarella/],
  ['Bakery', /bread|tortilla|flatbread|pitta|baguette|sourdough/],
  ['Tins & jars', /tin|chopped tomatoes|chickpea|beans|lentil|coconut|harissa|miso|kimchi|tahini|capers|paste|stock|soy|vinegar|mirin/],
  ['Pantry', /rice|pasta|spaghetti|orzo|noodle|soba|barley|bulgur|flour|sugar|oil|sesame|hazelnut|almond/],
];

export function aisleFor(name: string): string {
  const n = name.toLowerCase();
  for (const [aisle, re] of AISLES) if (re.test(n)) return aisle;
  return 'Other';
}
