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
}): NewEvidence[] {
  const out: NewEvidence[] = [];
  const d = REACTION_DELTA[opts.reaction];
  if (d !== 0 && opts.dishVector) {
    const strong = FLAVOR_DIMS.filter((k) => (opts.dishVector?.[k] ?? 0) >= 65).slice(0, 3);
    for (const k of strong) {
      out.push({
        kind: 'reaction', source: 'meal_log', sourceId: opts.logId, dimension: `flavor.${k}`, delta: d, weight: EVIDENCE_WEIGHT.reaction,
        note: `${opts.reaction} a dish led by ${FLAVOR_LABEL[k].toLowerCase()}`, idempotencyKey: `react:${opts.logId}:flavor.${k}`,
      });
    }
  }
  const c = normaliseCuisine(opts.cuisine ?? null);
  const cd = CUISINE_REACTION[opts.reaction];
  if (c && cd !== 0) {
    out.push({
      kind: 'reaction', source: 'meal_log', sourceId: opts.logId, dimension: `cuisine.${c}`, delta: cd, weight: EVIDENCE_WEIGHT.reaction,
      note: `${opts.reaction} ${cuisineLabel(c)} food`, idempotencyKey: `react:${opts.logId}:cuisine.${c}`,
    });
  }
  return out;
}

/** The single follow-up answer. Price and "not tonight" never become taste. */
export function feedbackEvidence(logId: string, text: string): { rows: NewEvidence[]; understood: { dimension: string; direction: number; phrase: string }[] } {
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
      delta: s.direction * FEEDBACK_POINTS, weight: EVIDENCE_WEIGHT.feedback,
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
        text: `${FLAVOR_LABEL[d]} ${b > a ? 'up' : 'down'} from ${a.toFixed(1)} to ${b.toFixed(1)}`, source, sourceId, createdAt: now,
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
  if (e.kind === 'correction') text = e.dimension.startsWith('behaviour.') ? `You set ${label} yourself` : `You set ${label} to ${(e.delta / 10).toFixed(1)}`;
  else if (direction === 'context') text = `Price noted for that visit (not a taste change)`;
  else text = `${label} ${direction === 'up' ? 'up' : 'down'}${e.note ? ` because you ${e.note.startsWith('“') ? `said ${e.note}` : e.note}` : ''}`;
  return { id: e.id, dimension: e.dimension, label, direction, text, source: e.source, sourceId: e.sourceId, createdAt: e.createdAt.toISOString() };
}
