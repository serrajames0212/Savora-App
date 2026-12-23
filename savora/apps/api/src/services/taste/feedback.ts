/**
 * Turns free-text meal feedback into explicit, reviewable signals.
 * Deterministic and testable; a model may later add nuance, but never numbers.
 *
 * Rules (see docs/TASTE_ENGINE.md):
 *  - "too X" / "too much X" / "overly X"           → X down
 *  - "not enough X" / "needed more X" / "more X"   → X up
 *  - "loved / liked / great ... X"                 → X up
 *  - "didn't like / hated / not a fan of ... X"    → X down
 *  - "too expensive"                               → context (budget), never taste
 *  - "not tonight" / "not in the mood"             → dismissal, never taste
 * A cuisine is never turned into a lifelong dislike by a single comment.
 */
import type { FlavorDim } from './dimensions';

export interface FeedbackSignal {
  dimension: string; // flavor.<dim> | texture.<t> | context.budget | context.dismiss
  direction: 1 | -1 | 0;
  phrase: string;
}

const LEXICON: { dim: FlavorDim | `texture.${string}`; words: RegExp }[] = [
  { dim: 'smokeChar', words: /\b(char|charred|charring|smok(e|y|ed)|grill(ed)?|burnt edges|blackened|bbq|barbecue|flame)\b/ },
  { dim: 'sweet', words: /\b(sweet|sweetness|sugary|sugar|honey(ed)?|glaze(d)?|syrup(y)?|cloying)\b/ },
  { dim: 'acidity', words: /\b(sour|sharp|acid(ic|ity)?|lemon(y)?|tang(y)?|vinegar(y)?|citrus(y)?|bright)\b/ },
  { dim: 'heat', words: /\b(spic(y|e)|hot|chil(l)?i|fiery|heat|burn(ing)?)\b/ },
  { dim: 'richness', words: /\b(rich|heavy|butter(y)?|cream(y)?|greasy|oily|fatty|indulgent)\b/ },
  { dim: 'salt', words: /\b(salt(y|ed)?|saline|briny)\b/ },
  { dim: 'bitter', words: /\b(bitter(ness)?)\b/ },
  { dim: 'umami', words: /\b(savou?ry|umami|depth|meaty|deep)\b/ },
  { dim: 'aromaticSpice', words: /\b(spiced|cumin|cardamom|cinnamon|clove|warm spice|warming)\b/ },
  { dim: 'aromaticIntensity', words: /\b(herb(y|s|al)?|fragrant|aromatic|basil|mint|coriander|lemongrass)\b/ },
  { dim: 'mineralClean', words: /\b(clean|light|delicate|fresh)\b/ },
  { dim: 'fermentation', words: /\b(funk(y)?|ferment(ed)?|pickled)\b/ },
  { dim: 'texture.crisp', words: /\b(crisp(y)?|crunch(y)?)\b/ },
  { dim: 'texture.silky', words: /\b(silky|smooth)\b/ },
];

const POSITIVE = /\b(lov(e|ed|ing)|lik(e|ed)|great|delicious|perfect|amazing|enjoy(ed)?|fantastic|best|good|nice|wonderful)\b/;
const NEGATIVE = /\b(didn'?t like|did not like|dislik(e|ed)|hated?|not a fan|awful|disappointing|too)\b/;
const TOO = /\b(too( much)?|overly|over-?)\s+(\w+)/;
const MORE = /\b(not enough|needed more|need more|could use more|wanted more|more)\b/;

export function parseFeedback(text: string): FeedbackSignal[] {
  const signals: FeedbackSignal[] = [];
  if (!text) return signals;
  const lower = text.toLowerCase().replace(/[’']/g, "'");

  if (/\b(too )?(expensive|pricey|overpriced|cost too much)\b/.test(lower)) {
    signals.push({ dimension: 'context.budget', direction: -1, phrase: 'price' });
  }
  if (/\bnot (tonight|today|in the mood|right now)\b/.test(lower)) {
    signals.push({ dimension: 'context.dismiss', direction: 0, phrase: 'not tonight' });
  }

  const clauses = lower.split(/\bbut\b|\bthough\b|\balthough\b|\bhowever\b|[,;.!?]|\band\b/).map((c) => c.trim()).filter(Boolean);
  for (const clause of clauses) {
    if (/\b(expensive|pricey|overpriced)\b/.test(clause)) continue;
    for (const { dim, words } of LEXICON) {
      const m = clause.match(words);
      if (!m) continue;
      let direction: 1 | -1 | 0 = 0;
      const tooMatch = clause.match(TOO);
      if (tooMatch && words.test(tooMatch[2])) direction = -1;
      else if (/\b(not enough|needed more|need more|could use more|wanted more)\b/.test(clause)) direction = 1;
      else if (/\b(didn'?t like|did not like|dislik(e|ed)|hated?|not a fan|awful)\b/.test(clause)) direction = -1;
      else if (MORE.test(clause)) direction = 1;
      else if (POSITIVE.test(clause)) direction = 1;
      else if (NEGATIVE.test(clause)) direction = -1;
      if (direction === 0) continue;
      const dimension = dim.startsWith('texture.') ? dim : `flavor.${dim}`;
      if (!signals.some((s) => s.dimension === dimension)) {
        signals.push({ dimension, direction, phrase: m[0] });
      }
    }
  }
  return signals;
}

/** The one follow-up question worth asking, chosen from what we don't yet know. */
export function followUpQuestion(reaction: string | null | undefined): string {
  if (reaction === 'disliked') return 'What put you off?';
  if (reaction === 'loved') return 'What made it work for you?';
  return 'What would you change?';
}
