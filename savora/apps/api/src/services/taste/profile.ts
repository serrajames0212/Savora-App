/**
 * Pure profile computation: stated answers + active evidence → current profile.
 * Because the profile is always recomputed from scratch, revoking a piece of
 * evidence (a corrected comment, a deleted meal) reverses its effect exactly.
 */
import type { OnboardingAnswers } from '@paliato/shared-types';
import {
  BEHAVIOUR_AXES,
  FLAVOR_DIMS,
  FLAVOR_LABEL,
  TEXTURES,
  clamp,
  type BehaviourAxis,
  type FlavorDim,
} from './dimensions';
import { computeBaseline, weightToConfidence } from './onboardingMap';
import { assignIdentity, type IdentityPrototype } from './identity';

/** How much each kind of evidence counts. Single source; tested. */
export const EVIDENCE_WEIGHT = {
  correction: 1.0, // the person told us directly
  feedback: 0.6, // a rated meal with a specific comment
  reaction: 0.3, // overall reaction to a meal (loved / disliked)
  save: 0.15, // curiosity only — never proof a meal was eaten
  search: 0, // travel interest only — never taste
} as const;

/** Points moved by one feedback signal before weighting (0..100 scale). */
export const FEEDBACK_POINTS = 12;
/** Cuisine scores cannot fall below this from meal evidence alone. */
export const CUISINE_FLOOR_FROM_EVIDENCE = 35;
/** Identity changes only when at least this many distinct meals agree. */
export const IDENTITY_MIN_SUPPORT = 3;

export interface EvidenceRow {
  id: string;
  kind: string;
  source: string;
  sourceId: string | null;
  dimension: string;
  delta: number;
  weight: number;
  note?: string | null;
  createdAt: Date;
  revokedAt?: Date | null;
}

export interface ComputedProfile {
  flavor: Record<FlavorDim, number>;
  confidence: Record<FlavorDim, number>;
  textures: Record<string, number>;
  behaviour: Record<BehaviourAxis, number>;
  behaviourKnown: Record<BehaviourAxis, boolean>;
  cuisines: Record<string, number>;
  identity: IdentityPrototype;
  secondary: IdentityPrototype | null;
  dominant: FlavorDim[];
  lessFavoured: FlavorDim[];
  uncertain: FlavorDim[];
  why: string[];
  budgetSensitivity: number;
}

const active = (e: EvidenceRow) => !e.revokedAt;

export function computeProfile(answers: OnboardingAnswers, evidenceIn: EvidenceRow[]): ComputedProfile {
  const base = computeBaseline(answers);
  const evidence = evidenceIn.filter(active).sort((a, b) => +a.createdAt - +b.createdAt);

  const flavor = { ...base.flavor };
  const weightSum = { ...base.flavorWeight };
  const support: Record<string, Set<string>> = {};

  for (const d of FLAVOR_DIMS) {
    const key = `flavor.${d}`;
    const rows = evidence.filter((e) => e.dimension === key);
    const lastCorrection = [...rows].reverse().find((e) => e.kind === 'correction');
    let score = lastCorrection ? lastCorrection.delta : base.flavor[d];
    for (const e of rows) {
      if (e.kind === 'correction') continue;
      if (lastCorrection && e.createdAt <= lastCorrection.createdAt) continue;
      score += e.delta * e.weight;
      if (e.kind === 'feedback' && e.sourceId) {
        const dirKey = `${key}:${Math.sign(e.delta)}`;
        (support[dirKey] ??= new Set()).add(e.sourceId);
      }
    }
    flavor[d] = clamp(score);
    weightSum[d] += rows.reduce((s, e) => s + Math.abs(e.weight), 0);
  }

  const confidence = {} as Record<FlavorDim, number>;
  for (const d of FLAVOR_DIMS) {
    const hasCorrection = evidence.some((e) => e.dimension === `flavor.${d}` && e.kind === 'correction');
    confidence[d] = Math.round(Math.max(weightToConfidence(weightSum[d]), hasCorrection ? 0.9 : 0) * 100) / 100;
  }

  const textures = { ...base.textures };
  for (const t of TEXTURES) {
    for (const e of evidence.filter((x) => x.dimension === `texture.${t}`)) {
      textures[t] = clamp((e.kind === 'correction' ? e.delta : textures[t] + e.delta * e.weight));
    }
  }

  const behaviour = { ...base.behaviour };
  const behaviourKnown = { ...base.behaviourKnown };
  for (const ax of BEHAVIOUR_AXES) {
    const corr = [...evidence].reverse().find((e) => e.dimension === `behaviour.${ax}` && e.kind === 'correction');
    if (corr) {
      behaviour[ax] = clamp(corr.delta);
      behaviourKnown[ax] = true;
    }
  }

  const cuisines = { ...base.cuisines };
  for (const e of evidence.filter((x) => x.dimension.startsWith('cuisine.'))) {
    const c = e.dimension.slice('cuisine.'.length);
    if (e.kind === 'correction') {
      cuisines[c] = clamp(e.delta);
      continue;
    }
    const before = cuisines[c] ?? 50;
    const next = before + e.delta * e.weight;
    cuisines[c] = clamp(Math.max(next, Math.min(before, CUISINE_FLOOR_FROM_EVIDENCE)));
  }

  // Identity uses stated flavour plus only those meal-driven changes that
  // several distinct meals agree on, so one dinner cannot rewrite who you are.
  const identityFlavor = { ...base.flavor };
  for (const d of FLAVOR_DIMS) {
    const up = support[`flavor.${d}:1`]?.size ?? 0;
    const down = support[`flavor.${d}:-1`]?.size ?? 0;
    const hasCorrection = evidence.some((e) => e.dimension === `flavor.${d}` && e.kind === 'correction');
    if (hasCorrection || up >= IDENTITY_MIN_SUPPORT || down >= IDENTITY_MIN_SUPPORT) identityFlavor[d] = flavor[d];
  }
  const id = assignIdentity({ behaviour, behaviourKnown, flavor: identityFlavor, flavorConfidence: confidence });

  const known = FLAVOR_DIMS.filter((d) => confidence[d] >= 0.25);
  const sortedKnown = [...known].sort((a, b) => flavor[b] - flavor[a]);
  const dominant = sortedKnown.filter((d) => flavor[d] >= 65).slice(0, 4);
  const lessFavoured = [...known].sort((a, b) => flavor[a] - flavor[b]).filter((d) => flavor[d] <= 38).slice(0, 3);
  const uncertain = FLAVOR_DIMS.filter((d) => confidence[d] < 0.25);

  const budgetEvidence = evidence.filter((e) => e.dimension === 'context.budget');
  const budgetSensitivity = clamp(50 + budgetEvidence.reduce((s, e) => s + e.delta * e.weight, 0));

  const why = explainIdentity(answers, id.primary, behaviour, behaviourKnown, dominant, base);

  return {
    flavor, confidence, textures, behaviour, behaviourKnown, cuisines,
    identity: id.primary, secondary: id.secondary, dominant, lessFavoured, uncertain, why, budgetSensitivity,
  };
}

function explainIdentity(
  answers: OnboardingAnswers,
  identity: IdentityPrototype,
  behaviour: Record<BehaviourAxis, number>,
  known: Record<BehaviourAxis, boolean>,
  dominant: FlavorDim[],
  base: ReturnType<typeof computeBaseline>
): string[] {
  const out: string[] = [];
  const s = answers.style ?? {};
  if (s.adventurousness === 'one-new-thing') out.push('You said you like a familiar dish with one new idea.');
  if (s.adventurousness === 'adventurous') out.push('You said you actively look for food you have never tried.');
  if (s.adventurousness === 'familiar') out.push('You said you prefer dishes you already know you enjoy.');
  if (s.refinement === 'refined') out.push('You lean towards refined food and settings.');
  if (s.refinement === 'rustic') out.push('You lean towards rustic, generous food.');
  if (s.complexity === 'simple') out.push('You prefer a few ingredients done well.');
  if (s.complexity === 'layered') out.push('You enjoy layered, complex dishes.');
  if (known.socialVsSolitary && behaviour.socialVsSolitary >= 75) out.push('You usually eat with a group.');
  for (const d of dominant.slice(0, 2)) {
    const top = [...base.flavorSources[d]].filter((x) => x.reaction === 'love' || x.reaction === 'stated' || x.reaction === 'a').sort((x, y) => y.weight - x.weight)[0];
    if (top) out.push(`${FLAVOR_LABEL[d]} stands out: you ${top.reaction === 'love' ? 'love' : 'chose'} “${top.label.replace(/^.*\? /, '')}”.`);
  }
  if (out.length === 0) out.push(`${identity.title} is the closest match to the answers you gave. Tell us more and it will sharpen.`);
  return out.slice(0, 4);
}

/** One-line flavour personality written by code from the same numbers. */
export function flavorPersonality(p: Pick<ComputedProfile, 'dominant' | 'lessFavoured' | 'uncertain'>): string {
  const lab = (d: FlavorDim) => FLAVOR_LABEL[d].toLowerCase();
  if (p.dominant.length === 0) return 'Still forming. A few more answers or meals will show what you are drawn to.';
  const lead = p.dominant.slice(0, 2).map(lab).join(' and ');
  const avoid = p.lessFavoured[0] ? `, with little appetite for ${lab(p.lessFavoured[0])}` : '';
  return `Drawn to ${lead}${avoid}.`;
}
