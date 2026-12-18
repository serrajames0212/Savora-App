/**
 * All ranking weights in one place. Changing a weight changes every feature
 * that ranks (Discover, Cook, Fridge, dish guidance). Covered by tests.
 */
export const RANKING_VERSION = 'ranking/1.1.0';

export const VENUE_WEIGHTS = {
  cuisine: 0.26,
  style: 0.14,
  occasion: 0.08,
  location: 0.1,
  budget: 0.14,
  availability: 0.12,
  flavourFit: 0.16,
} as const;

export const DISH_WEIGHTS = {
  flavour: 0.3,
  texture: 0.12,
  preparation: 0.12,
  mood: 0.22,
  feasibility: 0.15,
  novelty: 0.09,
} as const;

/** Estimated spend per person for provider price levels (EUR). */
export const PRICE_LEVEL_EUR: Record<number, { label: string; typical: number }> = {
  1: { label: '€', typical: 18 },
  2: { label: '€€', typical: 40 },
  3: { label: '€€€', typical: 80 },
  4: { label: '€€€€', typical: 150 },
};

export const FIT_THRESHOLDS = { strong: 0.7, good: 0.6, promising: 0.5 } as const;
