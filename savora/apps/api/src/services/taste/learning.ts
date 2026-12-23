/**
 * Turns what people do (log a meal, react, answer the one follow-up, correct
 * their profile) into reviewable evidence rows, and describes the effect of
 * that evidence in plain language. Every row can be revoked; revoking it and
 * recomputing restores the earlier profile exactly.
 */
import type { LearnedChange } from '@paliato/shared-types';
import { FLAVOR_DIMS, FLAVOR_LABEL, cuisineLabel, normaliseCuisine, toDisplay, type FlavorDim } from './dimensions';
import { parseFeedback } from './feedback';
import { EVIDENCE_WEIGHT, FEEDBACK_POINTS, type ComputedProfile } from './profile';
import type { NewEvidence } from './store';

export type Reaction = 'loved' | 'liked' | 'ok' | 'disliked';

const REACTION_DELTA: Record<Reaction, number> = { loved: 10, liked: 5, ok: 0, disliked: -10 };
const CUISINE_REACTION: Record<Reaction, number> = { loved: 15, liked: 8, ok: 0, disliked: -12 };

/**
 * A reaction is weak evidence. It nudges the dimensions the dish is clearly
 * about (score ≥ 65 in its own vector) and the cuisine; nothing else.
 */
export function reactionEvidence(opts: {
  logId: string;
  reaction: Reaction;
  dishVector?: Partial<Record<FlavorDim, number>> | null;
  cuisine?: string | null;
  /** From mealWeight(): someone else chose it, would/wouldn't order again. */
  multiplier?: number;
}): NewEvidence[] {
  const out: NewEvidence[] = [];
  const d = REACTION_DELTA[opts.reaction];
  const w = EVIDENCE_WEIGHT.reaction * (opts.multiplier ?? 1);
  if (d !== 0 && opts.dishVector) {
    const strong = FLAVOR_DIMS.filter((k) => (opts.dishVector?.[k] ?? 0) >= 65).slice(0, 3);
    for (const k of strong) {
      out.push({
        kind: 'reaction', source: 'meal_log', sourceId: opts.logId, dimension: `flavor.${k}`, delta: d, weight: w,
        note: `${opts.reaction} a dish led by ${FLAVOR_LABEL[k].toLowerCase()}`, idempotencyKey: `react:${opts.logId}:flavor.${k}`,
      });
    }
  }
  const c = normaliseCuisine(opts.cuisine ?? null);
  const cd = CUISINE_REACTION[opts.reaction];
  if (c && cd !== 0) {
    out.push({
      kind: 'reaction', source: 'meal_log', sourceId: opts.logId, dimension: `cuisine.${c}`, delta: cd, weight: w,
      note: `${opts.reaction} ${cuisineLabel(c)} food`, idempotencyKey: `react:${opts.logId}:cuisine.${c}`,
    });
  }
  return out;
}

/**
 * How much one meal counts. Someone else choosing the place halves it; "would
 * order it again" agreeing with the reaction sharpens it, disagreeing softens it.
 */
export function mealWeight(m: { reaction?: string | null; wouldHaveAgain?: boolean | null; chosenByMe?: boolean | null }): number {
  let w = m.chosenByMe === false ? 0.5 : 1;
  const positive = m.reaction === 'loved' || m.reaction === 'liked';
  const negative = m.reaction === 'disliked';
  if (m.wouldHaveAgain === true) w *= positive ? 1.25 : negative ? 0.75 : 1;
  if (m.wouldHaveAgain === false) w *= negative ? 1.25 : positive ? 0.75 : 1;
  return w;
}

/** Quick tags on a logged meal. Food tags teach taste; experience tags never do. */
export const FOOD_TAGS: Record<string, string> = {
  too_salty: 'too salty', too_sweet: 'too sweet', too_spicy: 'too spicy', too_rich: 'too rich', not_spicy_enough: 'not enough heat', loved_the_char: 'loved the char', fresh_and_bright: 'loved how fresh and bright it was',
};
export const EXPERIENCE_TAGS = ['great_value', 'too_expensive', 'slow_service', 'great_service', 'noisy', 'lovely_setting'] as const;

export function tagEvidence(logId: string, tags: string[], multiplier = 1): NewEvidence[] {
  const rows: NewEvidence[] = [];
  for (const t of tags) {
    if (t === 'too_expensive') {
      rows.push({ kind: 'context', source: 'meal_log', sourceId: logId, dimension: 'context.budget', delta: 10, weight: EVIDENCE_WEIGHT.feedback, note: 'tagged it too expensive', idempotencyKey: `tag:${logId}:context.budget` });
      continue;
    }
    const phrase = FOOD_TAGS[t];
    if (!phrase) continue; // experience tags are kept on the log only
    for (const s of parseFeedback(phrase)) {
      if (!s.dimension.startsWith('flavor.') && !s.dimension.startsWith('texture.')) continue;
      rows.push({ kind: 'feedback', source: 'meal_log', sourceId: logId, dimension: s.dimension, delta: s.direction * FEEDBACK_POINTS, weight: EVIDENCE_WEIGHT.feedback * multiplier, note: `“${phrase}”`, idempotencyKey: `tag:${logId}:${s.dimension}` });
    }
  }
  return rows;
}

/** The single follow-up answer. Price and "not tonight" never become taste. */
export function feedbackEvidence(logId: string, text: string, multiplier = 1): { rows: NewEvidence[]; understood: { dimension: string; direction: number; phrase: string }[] } {
  const signals = parseFeedback(text);
  const rows: NewEvidence[] = [];
  for (const s of signals) {
    if (s.dimension === 'context.dismiss') continue;
    if (s.dimension === 'context.budget') {
      rows.push({ kind: 'context', source: 'meal_log', sourceId: logId, dimension: 'context.budget', delta: 10, weight: EVIDENCE_WEIGHT.feedback, note: 'said it was expensive', idempotencyKey: `fb:${logId}:context.budget` });
      continue;
    }
    rows.push({
      kind: 'feedback', source: 'meal_log', sourceId: logId, dimension: s.dimension,
      delta: s.direction * FEEDBACK_POINTS, weight: EVIDENCE_WEIGHT.feedback * multiplier,
      note: `“${s.phrase}”`, idempotencyKey: `fb:${logId}:${s.dimension}`,
    });
  }
  return { rows, understood: signals };
}

function dimLabel(dimension: string): string {
  if (dimension.startsWith('flavor.')) return FLAVOR_LABEL[dimension.slice(7) as FlavorDim] ?? dimension;
  if (dimension.startsWith('cuisine.')) return cuisineLabel(dimension.slice(8));
  if (dimension.startsWith('texture.')) return `${dimension.slice(8)} textures`;
  if (dimension === 'context.budget') return 'Price sensitivity';
  return dimension;
}

/** Compares two computed profiles and names what moved, in display units. */
export function diffProfiles(before: ComputedProfile | null, after: ComputedProfile, source: string, sourceId: string | null): LearnedChange[] {
  const out: LearnedChange[] = [];
  const now = new Date().toISOString();
  if (!before) return out;
  for (const d of FLAVOR_DIMS) {
    const a = toDisplay(before.flavor[d]);
    const b = toDisplay(after.flavor[d]);
    if (Math.abs(b - a) >= 0.1) {
      out.push({
        id: `${source}:${sourceId}:${d}`, dimension: `flavor.${d}`, label: FLAVOR_LABEL[d], direction: b > a ? 'up' : 'down',
        text: b > a ? `A little more drawn to ${FLAVOR_LABEL[d].toLowerCase()}` : `A little less drawn to ${FLAVOR_LABEL[d].toLowerCase()}`, source, sourceId, createdAt: now,
      });
    }
  }
  for (const c of new Set([...Object.keys(before.cuisines), ...Object.keys(after.cuisines)])) {
    const a = Math.round(before.cuisines[c] ?? 50);
    const b = Math.round(after.cuisines[c] ?? 50);
    if (a !== b) {
      out.push({
        id: `${source}:${sourceId}:cuisine.${c}`, dimension: `cuisine.${c}`, label: cuisineLabel(c), direction: b > a ? 'up' : 'down',
        text: `${cuisineLabel(c)} ${b > a ? 'moves up' : 'moves down'} in your suggestions`, source, sourceId, createdAt: now,
      });
    }
  }
  if (Math.round(before.budgetSensitivity) !== Math.round(after.budgetSensitivity)) {
    out.push({ id: `${source}:${sourceId}:budget`, dimension: 'context.budget', label: 'Price', direction: 'context', text: 'Noted as price feedback for that visit only. Your taste profile did not change.', source, sourceId, createdAt: now });
  }
  if (before.identity.slug !== after.identity.slug) {
    out.push({ id: `${source}:${sourceId}:identity`, dimension: 'identity', label: 'Culinary Identity', direction: 'none', text: `Your Culinary Identity is now ${after.identity.title} (was ${before.identity.title}).`, source, sourceId, createdAt: now });
  }
  return out;
}

/** Human summary of evidence rows (for the "What Paliato learned" list). */
export function describeEvidence(e: { id: string; kind: string; source: string; sourceId: string | null; dimension: string; delta: number; note?: string | null; createdAt: Date }): LearnedChange {
  const label = dimLabel(e.dimension);
  const direction: LearnedChange['direction'] = e.dimension.startsWith('context.') ? 'context' : e.delta > 0 ? 'up' : e.delta < 0 ? 'down' : 'none';
  let text: string;
  if (e.kind === 'correction') text = `You adjusted ${label} yourself (before the genome learned only from meals)`;
  else if (direction === 'context') text = `Price noted for that visit (not a taste change)`;
  else text = `${label} ${direction === 'up' ? 'up' : 'down'}${e.note ? ` because you ${e.note.startsWith('“') ? `said ${e.note}` : e.note}` : ''}`;
  return { id: e.id, dimension: e.dimension, label, direction, text, source: e.source, sourceId: e.sourceId, createdAt: e.createdAt.toISOString() };
}
