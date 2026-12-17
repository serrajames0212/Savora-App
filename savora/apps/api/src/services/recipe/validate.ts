/**
 * Structured recipe validation. Runs on every recipe — library or model —
 * before anyone sees it. A recipe that fails is never shown.
 */
import { z } from 'zod';
import { checkRecipe, isBlocking, type ConstraintProfile, type Violation } from '../dietary/constraints';
import { headNoun, isStaple, pantryCovers, type PantryItem } from './pantry';
import type { Recipe } from './types';

export const recipeSchema = z.object({
  title: z.string().min(3).max(120),
  description: z.string().min(10).max(400),
  inspiration: z.string().max(160).default(''),
  origin: z.enum(['traditional', 'adaptation', 'original']).default('original'),
  mood: z.string(),
  moods: z.array(z.string()).default([]),
  cuisine: z.string(),
  dietaryType: z.string().default(''),
  servings: z.number().int().min(1).max(12),
  ingredients: z
    .array(
      z.object({
        name: z.string().min(1).max(80),
        quantity: z.number().positive().max(5000).nullable(),
        unit: z.string().max(12),
        note: z.string().max(160).default(''),
        optional: z.boolean().optional(),
        group: z.string().optional(),
        key: z.string().optional(),
      })
    )
    .min(3)
    .max(30),
  steps: z
    .array(
      z.object({
        step: z.number().int(),
        instruction: z.string().min(8).max(600),
        technique: z.string().max(40).default(''),
        minutes: z.number().min(0).max(400).nullable().optional(),
        cue: z.string().max(200).nullable().optional(),
      })
    )
    .min(2)
    .max(20),
  prep: z.number().int().min(0).max(240),
  cook: z.number().int().min(0).max(480),
  total: z.number().int().min(1).max(600),
  difficulty: z.enum(['low', 'medium', 'high']),
  equipment: z.array(z.string()).default([]),
  substitutions: z.array(z.object({ original: z.string(), substitute: z.string(), note: z.string().optional() })).default([]),
  plating: z.string().default(''),
  pairing: z.string().default(''),
  flavorVector: z.record(z.number().min(0).max(1)).default({}),
  textures: z.array(z.string()).default([]),
  techniques: z.array(z.string()).default([]),
  sensoryCues: z.array(z.string()).default([]),
  fingerprint: z.object({
    mood: z.string().default(''),
    mainIngredient: z.string(),
    base: z.string(),
    technique: z.string(),
    cuisine: z.string(),
    acid: z.string().default(''),
    aromatics: z.string().default(''),
    texture: z.string().default(''),
    style: z.string().default(''),
  }),
});

export interface ValidationOptions {
  constraints: ConstraintProfile;
  /** strict pantry: every required, non-staple ingredient must be available */
  strictPantry?: PantryItem[] | null;
  staplesAssumed?: boolean;
  maxMinutes?: number | null;
}

export interface ValidationResult {
  ok: boolean;
  problems: string[];
  violations: Violation[];
  dislikes: Violation[];
}

/** Plausible ranges per serving, to catch "2 kg salt" style errors. */
const PER_SERVING_MAX: Record<string, number> = { g: 600, kg: 0.6, ml: 600, l: 0.6, tbsp: 6, tsp: 6, whole: 6 };

export function validateRecipe(r: Recipe, opts: ValidationOptions): ValidationResult {
  const problems: string[] = [];
  const parsed = recipeSchema.safeParse(r);
  if (!parsed.success) {
    problems.push(...parsed.error.issues.slice(0, 5).map((iss) => `schema: ${iss.path.join('.')} ${iss.message}`));
  }

  if (Math.abs(r.prep + r.cook - r.total) > 5) problems.push(`time: prep ${r.prep} + cook ${r.cook} ≠ total ${r.total}`);
  const stepMinutes = r.steps.reduce((s, x) => s + (x.minutes ?? 0), 0);
  if (stepMinutes > r.total + 20) problems.push(`time: steps add up to ${stepMinutes} min but total is ${r.total}`);
  if (opts.maxMinutes && r.total > opts.maxMinutes * 1.25) problems.push(`time: ${r.total} min is well over the ${opts.maxMinutes} available`);

  const method = r.steps.map((s) => s.instruction.toLowerCase()).join(' ');
  for (const ing of r.ingredients) {
    if (isStaple(ing.name)) continue;
    const key = (ing.key ?? headNoun(ing.name)).toLowerCase();
    const head = headNoun(ing.name);
    if (!method.includes(key) && !method.includes(head) && !method.includes(ing.name.toLowerCase())) {
      problems.push(`method: “${ing.name}” is listed but never used in the steps`);
    }
    const max = PER_SERVING_MAX[ing.unit];
    if (ing.quantity !== null && max && ing.quantity / Math.max(1, r.servings) > max) {
      problems.push(`quantity: ${ing.quantity} ${ing.unit} ${ing.name} looks too large for ${r.servings}`);
    }
  }
  const stepNums = r.steps.map((s) => s.step);
  if (stepNums.some((n, idx) => n !== idx + 1)) problems.push('steps: numbering is not sequential');

  const all = checkRecipe(
    { title: r.title, ingredients: r.ingredients, steps: r.steps, substitutions: r.substitutions, platingSuggestion: r.plating },
    opts.constraints
  );
  const violations = all.filter(isBlocking);
  const dislikes = all.filter((v) => v.severity === 'dislike');
  for (const v of violations) problems.push(`dietary: ${v.rule} — “${v.term}” in ${v.where}${v.severity === 'uncertain' ? ' (may contain)' : ''}`);

  if (opts.strictPantry) {
    for (const ing of r.ingredients) {
      if (ing.optional) continue;
      if ((opts.staplesAssumed ?? true) && isStaple(ing.name)) continue;
      if (!pantryCovers(opts.strictPantry, ing)) problems.push(`pantry: “${ing.name}” is not in what you have`);
    }
  }

  return { ok: problems.length === 0, problems, violations, dislikes };
}

/** Drink pairings are optional: replace one that conflicts instead of blocking the dish. */
export function sanitisePairing<T extends Pick<Recipe, 'pairing'>>(r: T, constraints: ConstraintProfile): T {
  if (!r.pairing) return r;
  const v = checkRecipe({ ingredients: [], pairingSuggestion: r.pairing }, constraints).filter(isBlocking);
  return v.length ? { ...r, pairing: 'Sparkling water with a twist of citrus, or a pot of tea.' } : r;
}
