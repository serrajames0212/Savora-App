/**
 * One generation process for Cook and Fridge: constraints → candidates
 * (model or library) → validation → variety → ranking → persist.
 */
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import prisma from '../../lib/prisma';
import { aiAvailable, callJson, AI_MODEL } from '../../lib/ai';
import { FLAVOR_DIMS, FLAVOR_LABEL, cuisineLabel, type FlavorDim } from '../taste/dimensions';
import type { ComputedProfile } from '../taste/profile';
import { loadProfile } from '../taste/store';
import { rankDish, type RankResult } from '../taste/ranking';
import type { ConstraintProfile } from '../dietary/constraints';
import { LIBRARY } from './library';
import { checkNovelty, fingerprintHash, titleKey, upgradeFingerprint, type HistoryItem } from './novelty';
import { pantryFit, scaleRecipe, stripUnavailableOptionals, type PantryFit, type PantryItem } from './pantry';
import { recipeSchema, sanitisePairing, validateRecipe } from './validate';
import type { Recipe } from './types';

export type Mood = 'comfort' | 'bold' | 'deep' | 'ritual' | 'light' | 'surprise';
export const MOODS: Mood[] = ['comfort', 'bold', 'deep', 'ritual', 'light', 'surprise'];

export interface GenerateRequest {
  mode: 'mood' | 'fridge';
  mood?: Mood | null;
  craving?: string | null;
  servings?: number;
  maxMinutes?: number | null;
  effort?: 'low' | 'medium' | 'high' | null;
  skill?: 'beginner' | 'comfortable' | 'confident' | 'expert' | null;
  cuisine?: string | null;
  avoid?: string[];
  useFirst?: string[];
  pantry?: PantryItem[];
  pantryMode?: 'only' | 'extras';
  staplesAssumed?: boolean;
}

export interface GenerateOutcome {
  ok: true;
  recipeId: string;
  source: 'library' | 'model';
  rank: RankResult;
  pantry: PantryFit | null;
  note: string | null;
}
export interface GenerateFailure {
  ok: false;
  reason: 'no_profile' | 'exhausted' | 'constraints';
  message: string;
  suggestions: string[];
}

export async function loadConstraints(userId: string, extraAvoid: string[] = []): Promise<ConstraintProfile> {
  const d = await prisma.dietaryProfile.findUnique({ where: { userId } });
  return {
    allergies: d?.allergies ?? [],
    dietary: d?.restrictions ?? [],
    dislikes: [...(d?.dislikes ?? []), ...extraAvoid.filter(Boolean)],
  };
}

async function loadHistory(userId: string): Promise<HistoryItem[]> {
  const rows = await prisma.generatedRecipe.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    select: { id: true, title: true, titleKey: true, fingerprint: true, fingerprintHash: true },
  });
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    titleKey: r.titleKey,
    fingerprintHash: r.fingerprintHash,
    fingerprint: upgradeFingerprint(r.fingerprint as never, r.title),
  }));
}

interface Scored {
  recipe: Recipe;
  rank: RankResult;
  pantry: PantryFit | null;
  total: number;
  similarity: number;
}

function scoreCandidate(r: Recipe, p: ComputedProfile, req: GenerateRequest, history: HistoryItem[]): Scored {
  const nov = checkNovelty(r, history);
  const rank = rankDish(
    { id: r.libraryId ?? r.title, title: r.title, flavor: r.flavorVector, textures: r.textures, techniques: r.techniques, moods: r.moods, totalMinutes: r.total, difficulty: r.difficulty, similarity: nov.maxSimilarity },
    p,
    { mood: req.mood ?? null, maxMinutes: req.maxMinutes ?? null, skill: req.skill ?? null }
  );
  let total = rank.score;
  let pf: PantryFit | null = null;
  if (req.mode === 'fridge' && req.pantry) {
    pf = pantryFit(r, req.pantry, req.staplesAssumed ?? true);
    total += 0.35 * pf.coverage - 0.05 * pf.missingEssential.length;
    const first = (req.useFirst ?? []).filter((u) => pf!.have.some((h) => h.toLowerCase().includes(u.toLowerCase().replace(/s$/, ''))));
    total += 0.05 * first.length;
  }
  if (req.craving) {
    const words = req.craving.toLowerCase().split(/\W+/).filter((w) => w.length > 3);
    const hay = `${r.title} ${r.description} ${r.cuisine} ${r.sensoryCues.join(' ')} ${r.ingredients.map((i) => i.name).join(' ')}`.toLowerCase();
    total += 0.08 * words.filter((w) => hay.includes(w)).length;
  }
  if (req.cuisine) total += r.cuisine === req.cuisine ? 0.15 : -0.05;
  if (req.mood === 'surprise') {
    // A surprise introduces a cuisine the person has not told us about — within their constraints.
    total += p.cuisines[r.cuisine] === undefined ? 0.08 : -0.02;
  }
  return { recipe: r, rank, pantry: pf, total, similarity: nov.maxSimilarity };
}

const MODEL_RECIPE = recipeSchema;

async function modelCandidate(userId: string, p: ComputedProfile, c: ConstraintProfile, req: GenerateRequest, history: HistoryItem[]): Promise<Recipe | null> {
  if (!aiAvailable()) return null;
  const likes = FLAVOR_DIMS.filter((d) => p.confidence[d] >= 0.25 && p.flavor[d] >= 65).map((d) => FLAVOR_LABEL[d]);
  const dislikes = FLAVOR_DIMS.filter((d) => p.confidence[d] >= 0.25 && p.flavor[d] <= 38).map((d) => FLAVOR_LABEL[d]);
  const user = JSON.stringify({
    task: req.mode === 'fridge' ? 'Create one recipe from the pantry' : 'Create one recipe for tonight',
    mood: req.mood ?? 'open', craving: req.craving ?? null, servings: req.servings ?? 2, maxMinutes: req.maxMinutes ?? null,
    skill: req.skill ?? null, cuisine: req.cuisine ?? null,
    pantry: req.pantry?.map((x) => x.name) ?? null,
    pantryMode: req.pantryMode ?? null,
    staplesAssumed: req.staplesAssumed === false ? [] : ['salt', 'black pepper', 'water'],
    flavourLikes: likes, flavourDislikes: dislikes,
    textures: Object.entries(p.textures).filter(([, v]) => v >= 70).map(([t]) => t),
    hardExclusions: { allergies: c.allergies, dietary: c.dietary }, avoidIngredients: c.dislikes,
    doNotRepeat: history.slice(0, 12).map((h) => ({ title: h.title, main: h.fingerprint.mainIngredient, technique: h.fingerprint.technique })),
  });
  const system = `You write one excellent home recipe as JSON for Paliato. Rules: never include anything that conflicts with hardExclusions, including in sauces, stocks, garnishes and substitutions; avoid avoidIngredients; if pantryMode is "only", use only pantry items plus staplesAssumed; metric quantities as numbers for the given servings; every ingredient must be used in the steps; realistic timings where prep + cook = total; mark adaptations honestly in "origin". Do not make nutrition or health claims. Return only JSON with keys: title, description, inspiration, origin (traditional|adaptation|original), mood, moods[], cuisine (lowercase), dietaryType, servings, ingredients[{name,quantity|null,unit(g|ml|tsp|tbsp|whole|clove|slice|pinch|sprig|''),note,optional?,group?}], steps[{step,instruction,technique,minutes,cue}], prep, cook, total, difficulty(low|medium|high), equipment[], substitutions[{original,substitute,note?}], plating, pairing, flavorVector{${FLAVOR_DIMS.join(',')}: 0..1}, textures[], techniques[], sensoryCues[], fingerprint{mood,mainIngredient,base,technique,cuisine,acid,aromatics,texture,style}.`;
  const res = await callJson({ purpose: `recipe:${req.mode}`, system, user, schema: MODEL_RECIPE as unknown as z.ZodType<Recipe>, userId, attempts: 2 });
  return res ? (res.value as Recipe) : null;
}

export async function generateRecipe(userId: string, req: GenerateRequest): Promise<GenerateOutcome | GenerateFailure> {
  const p = await loadProfile(userId);
  if (!p) return { ok: false, reason: 'no_profile', message: 'Finish your taste profile first.', suggestions: [] };
  const constraints = await loadConstraints(userId, req.avoid ?? []);
  const history = await loadHistory(userId);
  const servings = Math.max(1, Math.min(12, req.servings ?? 2));
  const strict = req.mode === 'fridge' && req.pantryMode === 'only' ? req.pantry ?? [] : null;

  const prepare = (r: Recipe): Recipe => {
    let x = scaleRecipe(r, servings);
    if (strict) x = stripUnavailableOptionals(x, strict, req.staplesAssumed ?? true);
    return sanitisePairing(x, constraints);
  };
  const passes = (r: Recipe) =>
    validateRecipe(r, { constraints, strictPantry: strict, staplesAssumed: req.staplesAssumed ?? true, maxMinutes: req.maxMinutes ?? null });

  let chosen: Scored | null = null;
  let source: 'library' | 'model' = 'library';

  // 1) Model path (bounded), validated exactly like the library.
  for (let attempt = 0; attempt < 2 && aiAvailable(); attempt++) {
    const m = await modelCandidate(userId, p, constraints, req, history);
    if (!m) break;
    const r = prepare({ ...m, servings: m.servings || servings });
    const v = passes(r);
    const sc = scoreCandidate(r, p, req, history);
    if (v.ok && sc.similarity < 0.72) {
      chosen = sc;
      source = 'model';
      break;
    }
    console.warn('[recipe] model candidate rejected:', v.problems.slice(0, 3).join('; ') || `too similar (${sc.similarity})`);
  }

  // 2) Library path: rank every valid, novel candidate.
  let rejectedForConstraints = 0;
  let rejectedForVariety = 0;
  let rejectedForPantry = 0;
  if (!chosen) {
    const pool: Scored[] = [];
    for (const base of LIBRARY) {
      const r = prepare(base);
      const v = passes(r);
      if (!v.ok) {
        if (v.violations.length) rejectedForConstraints++;
        else if (v.problems.some((x) => x.startsWith('pantry'))) rejectedForPantry++;
        continue;
      }
      const sc = scoreCandidate(r, p, req, history);
      if (sc.similarity >= 0.72) {
        rejectedForVariety++;
        continue;
      }
      if (req.mode === 'fridge' && sc.pantry && sc.pantry.coverage < (req.pantryMode === 'extras' ? 0.4 : 1)) {
        rejectedForPantry++;
        continue;
      }
      // Dislikes are avoided where possible: heavy penalty, not a hard block.
      if (v.dislikes.length) sc.total -= 0.25;
      pool.push(sc);
    }
    pool.sort((a, b) => b.total - a.total || a.recipe.title.localeCompare(b.recipe.title));
    chosen = pool[0] ?? null;
  }

  if (!chosen) {
    const suggestions: string[] = [];
    if (rejectedForVariety) suggestions.push('Choose a different mood, or reopen one of your saved recipes.');
    if (rejectedForPantry) suggestions.push(req.pantryMode === 'only' ? 'Allow a few extras, or add another ingredient you have.' : 'Add a few more ingredients.');
    if (req.maxMinutes) suggestions.push('Allow a little more time.');
    if (rejectedForConstraints) suggestions.push('Your dietary boundaries rule out the remaining ideas. They stay in place; try another mood or ingredient.');
    const reason = rejectedForVariety && !rejectedForPantry && !rejectedForConstraints ? 'exhausted' : 'constraints';
    return {
      ok: false,
      reason,
      message: reason === 'exhausted'
        ? 'Everything that fits right now is too close to something you have already had.'
        : 'Nothing we can stand behind fits all of these limits.',
      suggestions,
    };
  }

  const r = chosen.recipe;
  const why = chosen.rank.reasons.map((x) => x.text);
  if (chosen.pantry && req.mode === 'fridge') why.unshift(`Uses ${chosen.pantry.have.slice(0, 4).join(', ')} from what you have.`);
  const fp = { ...r.fingerprint, mood: req.mood ?? r.mood, coreBase: r.fingerprint.base, cuisineInspiration: r.fingerprint.cuisine, cookingMethod: r.fingerprint.technique, acidSource: r.fingerprint.acid, aromaticLayer: r.fingerprint.aromatics, textureElement: r.fingerprint.texture, dietaryType: r.dietaryType };
  const dominant = Object.entries(r.flavorVector).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0)).slice(0, 2).map(([d]) => FLAVOR_LABEL[d as FlavorDim]);
  const secondary = Object.entries(r.flavorVector).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0)).slice(2, 4).map(([d]) => FLAVOR_LABEL[d as FlavorDim]);

  const saved = await prisma.generatedRecipe.create({
    data: {
      userId,
      title: r.title,
      description: r.description,
      mood: req.mood ?? r.mood,
      cuisineInspiration: cuisineLabel(r.cuisine),
      dietaryType: r.dietaryType,
      ingredients: r.ingredients.map((i) => ({ ...i, amount: i.quantity === null ? 'to taste' : `${i.quantity}${i.unit && i.unit !== 'whole' ? ` ${i.unit}` : ''}` })) as unknown as Prisma.InputJsonValue,
      steps: r.steps as unknown as Prisma.InputJsonValue,
      prepTime: r.prep,
      cookTime: r.cook,
      totalTime: r.total,
      difficulty: r.difficulty,
      platingSuggestion: r.plating,
      pairingSuggestion: r.pairing,
      whyThisFits: why.join(' '),
      flavorProfile: {
        dominant, secondary, texture: r.textures.join(', '), aroma: r.sensoryCues.join(', '),
        vector: r.flavorVector, textures: r.textures, techniques: r.techniques, moods: r.moods,
        inspiration: r.inspiration, origin: r.origin, cuisine: r.cuisine, libraryId: r.libraryId ?? null,
        rank: { fit: chosen.rank.fit, confidence: chosen.rank.confidence, reasons: chosen.rank.reasons, tradeOff: chosen.rank.tradeOff },
        pantry: chosen.pantry,
      } as unknown as Prisma.InputJsonValue,
      fingerprint: fp as unknown as Prisma.InputJsonValue,
      source: req.mode,
      servings: r.servings,
      equipment: r.equipment as unknown as Prisma.InputJsonValue,
      substitutions: r.substitutions as unknown as Prisma.InputJsonValue,
      sensoryCues: r.sensoryCues as unknown as Prisma.InputJsonValue,
      provider: source === 'model' ? AI_MODEL : 'paliato-library',
      titleKey: titleKey(r.title),
      fingerprintHash: fingerprintHash(r.fingerprint),
    },
  });
  await prisma.recipeHistory.create({ data: { userId, recipeId: saved.id } });

  return {
    ok: true,
    recipeId: saved.id,
    source,
    rank: chosen.rank,
    pantry: chosen.pantry,
    note: source === 'library' ? 'From the Paliato kitchen library, chosen for you by your taste profile.' : null,
  };
}

/** One serialiser for every endpoint that returns a recipe (exact saved version). */
export function serialiseRecipe(r: Prisma.GeneratedRecipeGetPayload<object>) {
  const fp = (r.flavorProfile ?? {}) as Record<string, unknown>;
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    mood: r.mood,
    cuisineInspiration: r.cuisineInspiration,
    dietaryType: r.dietaryType,
    servings: r.servings,
    ingredients: r.ingredients,
    steps: r.steps,
    cookingTime: { prep: r.prepTime, cook: r.cookTime, total: r.totalTime },
    difficulty: r.difficulty,
    equipment: r.equipment ?? [],
    substitutions: r.substitutions ?? [],
    sensoryCues: r.sensoryCues ?? [],
    platingSuggestion: r.platingSuggestion,
    pairingSuggestion: r.pairingSuggestion,
    whyThisFits: r.whyThisFits,
    flavorProfile: { dominant: fp.dominant ?? [], secondary: fp.secondary ?? [], texture: fp.texture ?? '', aroma: fp.aroma ?? '' },
    inspiration: (fp.inspiration as string) ?? null,
    origin: (fp.origin as string) ?? null,
    rank: fp.rank ?? null,
    pantry: fp.pantry ?? null,
    fingerprint: r.fingerprint,
    source: r.source,
    provider: r.provider,
    createdAt: r.createdAt,
  };
}
