/** API response shapes for the taste engine (shared with the web app). */

export interface FlavorAxisView {
  dim: string;
  label: string;
  /** 0..10 for display; null when unknown */
  score: number | null;
  confidence: number;
  plain: string;
  foods: string[];
}

export interface IdentityView {
  slug: string;
  title: string;
  portrait: string;
  secondary: { slug: string; title: string } | null;
  traits: string[];
  cuisineAffinity: { cuisine: string; label: string; strength: 'strong' | 'growing' | 'curious' }[];
  settings: string[];
  why: string[];
}

export interface TasteProfileView {
  engineVersion: string;
  identity: IdentityView;
  flavor: {
    axes: FlavorAxisView[];
    dominant: string[];
    lessFavoured: string[];
    uncertain: string[];
    personality: string;
    textures: { texture: string; score: number }[];
  };
  dietary: { allergies: string[]; dietary: string[]; dislikes: string[]; noneConfirmed: boolean };
  updatedAt: string;
}

export interface RankedReason {
  /** Plain-English sentence grounded in the same numbers used to rank */
  text: string;
  component: string;
  weight: number;
}

export type FitLabel = 'Strong fit' | 'Good fit' | 'Promising' | 'Worth a look';
export type ConfidenceLabel = 'high' | 'medium' | 'low';

export interface LearnedChange {
  id: string;
  dimension: string;
  label: string;
  direction: 'up' | 'down' | 'context' | 'none';
  text: string;
  source: string;
  sourceId: string | null;
  createdAt: string;
}
