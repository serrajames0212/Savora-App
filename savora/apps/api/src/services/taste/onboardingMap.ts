/**
 * Deterministic mapping from onboarding answers to baseline scores.
 * Documented in docs/TASTE_ENGINE.md. No model is involved, so the same
 * answers always produce the same profile.
 */
import {
  CONTRASTS,
  FOOD_ITEMS,
  type ContrastAnswer,
  type FoodReaction,
  type OnboardingAnswers,
} from '@paliato/shared-types';
import {
  BEHAVIOUR_AXES,
  FLAVOR_DIMS,
  TEXTURES,
  clamp,
  type BehaviourAxis,
  type FlavorDim,
} from './dimensions';

/** Score implied by a reaction to a recognisable food. */
export const REACTION_VALUE: Record<Exclude<FoodReaction, 'untried'>, number> = {
  love: 92,
  like: 72,
  meh: 45,
  dislike: 12,
};

/** A preferred side of a contrast: strong positive; the other side: mild. */
const CONTRAST_PREFERRED = { value: 82, weight: 0.7 };
const CONTRAST_OTHER = { value: 45, weight: 0.3 };
const CONTRAST_BOTH = { value: 75, weight: 0.5 };
/** Detailed adjustment is a direct statement and dominates the food signals. */
const FINE_TUNE_WEIGHT = 3;

/** confidence = 1 - e^(-evidenceWeight / K). One strong food answer ≈ 0.55. */
const CONFIDENCE_K = 1.25;
export const weightToConfidence = (w: number): number => (w <= 0 ? 0 : 1 - Math.exp(-w / CONFIDENCE_K));

export interface Baseline {
  flavor: Record<FlavorDim, number>;
  flavorWeight: Record<FlavorDim, number>;
  textures: Record<string, number>;
  behaviour: Record<BehaviourAxis, number>;
  behaviourKnown: Record<BehaviourAxis, boolean>;
  cuisines: Record<string, number>;
  /** Which answers drove each flavour dimension, for "why this fits you". */
  flavorSources: Record<FlavorDim, { label: string; reaction: string; weight: number }[]>;
}

export function computeBaseline(a: OnboardingAnswers): Baseline {
  const sum = {} as Record<FlavorDim, number>;
  const w = {} as Record<FlavorDim, number>;
  const sources = {} as Baseline['flavorSources'];
  for (const d of FLAVOR_DIMS) {
    sum[d] = 0;
    w[d] = 0;
    sources[d] = [];
  }
  const add = (d: FlavorDim, value: number, weight: number, label: string, reaction: string) => {
    sum[d] += value * weight;
    w[d] += weight;
    sources[d].push({ label, reaction, weight });
  };

  for (const item of FOOD_ITEMS) {
    const r = a.foods?.[item.id];
    if (!r || r === 'untried') continue; // skipped or untried = unknown, never a midpoint
    for (const [dim, weight] of Object.entries(item.signals)) {
      add(dim as FlavorDim, REACTION_VALUE[r], weight ?? 0, item.label, r);
    }
  }

  const textures: Record<string, number> = {};
  for (const t of TEXTURES) textures[t] = 50;

  for (const c of CONTRASTS) {
    const ans: ContrastAnswer | undefined = a.contrasts?.[c.id];
    if (!ans || ans === 'untried' || ans === 'depends') continue;
    const sides: [typeof c.a, { value: number; weight: number }][] =
      ans === 'both'
        ? [[c.a, CONTRAST_BOTH], [c.b, CONTRAST_BOTH]]
        : ans === 'a'
          ? [[c.a, CONTRAST_PREFERRED], [c.b, CONTRAST_OTHER]]
          : [[c.b, CONTRAST_PREFERRED], [c.a, CONTRAST_OTHER]];
    for (const [side, s] of sides) {
      for (const d of side.dims ?? []) add(d as FlavorDim, s.value, s.weight, `${c.question} ${side.label}`, ans);
      if (side.texture) textures[side.texture] = s.value;
    }
  }

  for (const [dim, v] of Object.entries(a.fineTune ?? {})) {
    if (typeof v !== 'number' || Number.isNaN(v)) continue;
    if (!(FLAVOR_DIMS as readonly string[]).includes(dim)) continue;
    add(dim as FlavorDim, clamp(v), FINE_TUNE_WEIGHT, 'Your detailed adjustment', 'stated');
  }

  const flavor = {} as Record<FlavorDim, number>;
  for (const d of FLAVOR_DIMS) flavor[d] = w[d] > 0 ? clamp(sum[d] / w[d]) : 50;

  // Behaviour axes
  const behaviour = {} as Record<BehaviourAxis, number>;
  const known = {} as Record<BehaviourAxis, boolean>;
  for (const ax of BEHAVIOUR_AXES) {
    behaviour[ax] = 50;
    known[ax] = false;
  }
  const s = a.style ?? {};
  const setAx = (ax: BehaviourAxis, v: number | undefined) => {
    if (v === undefined) return;
    behaviour[ax] = clamp(v);
    known[ax] = true;
  };
  const advMap = { familiar: 20, 'one-new-thing': 55, adventurous: 88 } as const;
  if (s.adventurousness) {
    const curiousBonus = Math.min(10, (a.cuisinesCurious?.length ?? 0) * 2);
    setAx('adventurousness', advMap[s.adventurousness] + curiousBonus);
    setAx('comfortVsNovelty', advMap[s.adventurousness]);
  }
  if (s.refinement) setAx('luxuryVsRustic', { rustic: 20, both: 50, refined: 82 }[s.refinement]);
  if (s.complexity) setAx('complexityTolerance', { simple: 25, balanced: 55, layered: 85 }[s.complexity]);
  if (s.social) setAx('socialVsSolitary', { solo: 20, small: 55, big: 85 }[s.social]);
  if (s.ritual) setAx('ritualVsSpontaneity', { ritual: 80, both: 50, spontaneous: 20 }[s.ritual]);
  if (s.atmosphere && s.atmosphere.length) {
    const formal = s.atmosphere.includes('formal') ? 1 : 0;
    const casual = s.atmosphere.some((x) => x === 'casual' || x === 'buzzy' || x === 'outdoor') ? 1 : 0;
    setAx('finingDiningAffinity', formal && !casual ? 85 : formal && casual ? 60 : 22);
  }

  const cuisines: Record<string, number> = {};
  for (const c of a.cuisinesLoved ?? []) cuisines[c] = 80;
  for (const c of a.cuisinesCurious ?? []) cuisines[c] = Math.max(cuisines[c] ?? 0, 60);

  return { flavor, flavorWeight: w, textures, behaviour, behaviourKnown: known, cuisines, flavorSources: sources };
}
