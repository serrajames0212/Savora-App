/**
 * Meaningful variety. Shared by Cook and Fridge.
 *
 * - Similarity to history is the MAXIMUM over the recent window (the closest
 *   prior dish), never the minimum: one distant recipe cannot hide a duplicate.
 * - Exact duplicates (same normalised title or same fingerprint hash) are
 *   detected across the whole history, beyond the window.
 */
import crypto from 'crypto';
import type { RecipeFingerprintV2 } from './types';

export const NOVELTY_WINDOW = 50;
export const TOO_SIMILAR = 0.72;

/** Field weights: changing the herb is not a new dish; changing the main and technique is. */
export const FINGERPRINT_WEIGHTS: Record<keyof Omit<RecipeFingerprintV2, 'coreBase' | 'cuisineInspiration' | 'cookingMethod' | 'acidSource' | 'aromaticLayer' | 'textureElement' | 'dietaryType' | 'mood'>, number> = {
  mainIngredient: 0.26,
  base: 0.16,
  technique: 0.18,
  cuisine: 0.12,
  style: 0.12,
  acid: 0.06,
  texture: 0.06,
  aromatics: 0.04,
};

const STOP = new Set(['with', 'and', 'the', 'a', 'an', 'of', 'in', 'on', 'for', 'style', 'my', 'easy', 'quick', 'simple', 'perfect', 'best']);
const SYNONYM: Record<string, string> = {
  zucchini: 'courgette', courgettes: 'courgette', eggplant: 'aubergine', aubergines: 'aubergine',
  cilantro: 'coriander', scallion: 'spring onion', scallions: 'spring onion', shrimp: 'prawn', prawns: 'prawn',
  eggs: 'egg', lemony: 'lemon', zesty: 'lemon', chickpeas: 'chickpea', noodles: 'noodle', mussels: 'mussel',
  // herbs swap freely — they do not make a dish new
  basil: 'herb', parsley: 'herb', mint: 'herb', dill: 'herb', chives: 'herb', tarragon: 'herb',
};

export function normaliseToken(t: string): string {
  const w = t.toLowerCase().replace(/[^a-zà-ÿ]/g, '');
  return SYNONYM[w] ?? w.replace(/(ies)$/, 'y').replace(/(?<=[^s])s$/, '');
}

/** Order-insensitive key: "Lemon Chicken with Basil" == "basil lemon chicken". */
export function titleKey(title: string): string {
  return title
    .split(/\s+/)
    .map(normaliseToken)
    .filter((w) => w && !STOP.has(w))
    .sort()
    .join(' ');
}

const norm = (v: string | undefined | null) => (v ? normaliseToken(v.split(/\s+/).pop() ?? v) : '');

export function fingerprintHash(f: RecipeFingerprintV2): string {
  const parts = Object.keys(FINGERPRINT_WEIGHTS).map((k) => norm((f as unknown as Record<string, string>)[k]));
  return crypto.createHash('sha1').update(parts.join('|')).digest('hex').slice(0, 16);
}

/** Accepts both the new fingerprint and the legacy one stored by older recipes. */
export function upgradeFingerprint(f: Partial<RecipeFingerprintV2> | null | undefined, title = ''): RecipeFingerprintV2 {
  const x = f ?? {};
  return {
    mood: x.mood ?? '',
    mainIngredient: x.mainIngredient ?? x.coreBase ?? title.split(' ').slice(-1)[0] ?? '',
    base: x.base ?? x.coreBase ?? '',
    technique: x.technique ?? x.cookingMethod ?? '',
    cuisine: x.cuisine ?? x.cuisineInspiration ?? '',
    acid: x.acid ?? x.acidSource ?? '',
    aromatics: x.aromatics ?? x.aromaticLayer ?? '',
    texture: x.texture ?? x.textureElement ?? '',
    style: x.style ?? '',
  };
}

export function similarity(a: RecipeFingerprintV2, b: RecipeFingerprintV2): number {
  let s = 0;
  for (const [k, w] of Object.entries(FINGERPRINT_WEIGHTS)) {
    const av = norm((a as unknown as Record<string, string>)[k]);
    const bv = norm((b as unknown as Record<string, string>)[k]);
    if (av && bv && av === bv) s += w;
  }
  return Math.round(s * 1000) / 1000;
}

export interface HistoryItem {
  id: string;
  title: string;
  titleKey: string | null;
  fingerprint: RecipeFingerprintV2;
  fingerprintHash: string | null;
}

export interface NoveltyResult {
  maxSimilarity: number;
  closest: { id: string; title: string } | null;
  exactDuplicate: { id: string; title: string; reason: 'title' | 'fingerprint' } | null;
  tooSimilar: boolean;
}

/**
 * @param recentFirst history ordered newest first (the whole history may be passed;
 *        similarity uses the first NOVELTY_WINDOW, exact checks use all of it)
 */
export function checkNovelty(candidate: { title: string; fingerprint: RecipeFingerprintV2 }, recentFirst: HistoryItem[]): NoveltyResult {
  const key = titleKey(candidate.title);
  const hash = fingerprintHash(candidate.fingerprint);
  let exactDuplicate: NoveltyResult['exactDuplicate'] = null;
  for (const h of recentFirst) {
    if ((h.titleKey ?? titleKey(h.title)) === key) {
      exactDuplicate = { id: h.id, title: h.title, reason: 'title' };
      break;
    }
    if ((h.fingerprintHash ?? fingerprintHash(h.fingerprint)) === hash) {
      exactDuplicate = { id: h.id, title: h.title, reason: 'fingerprint' };
      break;
    }
  }
  let maxSimilarity = 0;
  let closest: NoveltyResult['closest'] = null;
  for (const h of recentFirst.slice(0, NOVELTY_WINDOW)) {
    const sim = similarity(candidate.fingerprint, h.fingerprint);
    if (sim > maxSimilarity) {
      maxSimilarity = sim;
      closest = { id: h.id, title: h.title };
    }
  }
  if (exactDuplicate) maxSimilarity = 1;
  return { maxSimilarity, closest, exactDuplicate, tooSimilar: !!exactDuplicate || maxSimilarity >= TOO_SIMILAR };
}
