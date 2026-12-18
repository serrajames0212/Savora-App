/**
 * Synthetic test diners from the founder brief. No real personal data.
 * Used by automated tests and the local demo seed.
 */
import { EMPTY_ANSWERS, type OnboardingAnswers } from '@paliato/shared-types';

/** Sharp citrus, clean flavours, umami, crisp textures; simple casual places; no sugary glazes; low chilli. */
export const DINER_A: OnboardingAnswers = {
  ...EMPTY_ANSWERS,
  allergiesNone: true,
  dietaryNone: true,
  dislikes: [],
  cuisinesLoved: ['japanese', 'peruvian', 'seafood', 'italian'],
  cuisinesCurious: ['vietnamese'],
  foods: {
    lemon_fish: 'love', pickles: 'love', sushi_rice: 'love', parmesan: 'like', mushrooms: 'like',
    charred_aubergine: 'meh', glazed_ribs: 'dislike', hot_curry: 'dislike', cardamom_bun: 'meh', espresso: 'like',
    kimchi: 'like', oysters: 'love', butter_steak: 'meh', thai_herbs: 'like', fries: 'like', creme_brulee: 'dislike',
    clear_broth: 'love', blue_cheese: 'meh',
  },
  contrasts: { crisp_silky: 'a', citrus_butter: 'a', smoky_clean: 'b', spice_heat: 'a', crunch_tender: 'a' },
  cooking: { confidence: 'comfortable', weeknightMinutes: 25 },
  style: { adventurousness: 'one-new-thing', refinement: 'rustic', complexity: 'simple', social: 'small', ritual: 'spontaneous', pace: 'quick', atmosphere: ['casual'] },
};

/** Deep roasted flavours, smoke, aromatic spice, richness, slow cooking; adventurous; formal rooms. */
export const DINER_B: OnboardingAnswers = {
  ...EMPTY_ANSWERS,
  allergiesNone: true,
  dietaryNone: true,
  dislikes: [],
  cuisinesLoved: ['lebanese', 'indian', 'french', 'steakhouse', 'north-african'],
  cuisinesCurious: ['ethiopian', 'korean', 'peruvian'],
  foods: {
    lemon_fish: 'meh', pickles: 'meh', sushi_rice: 'like', parmesan: 'love', mushrooms: 'love',
    charred_aubergine: 'love', glazed_ribs: 'like', hot_curry: 'like', cardamom_bun: 'love', espresso: 'love',
    kimchi: 'like', oysters: 'meh', butter_steak: 'love', thai_herbs: 'like', fries: 'like', creme_brulee: 'like',
    clear_broth: 'dislike', blue_cheese: 'love',
  },
  contrasts: { crisp_silky: 'both', citrus_butter: 'b', smoky_clean: 'a', spice_heat: 'a', crunch_tender: 'b' },
  cooking: { confidence: 'confident', weeknightMinutes: 40 },
  style: { adventurousness: 'adventurous', refinement: 'refined', complexity: 'layered', social: 'big', ritual: 'ritual', pace: 'lingering', atmosphere: ['formal', 'intimate'] },
};

/** Synthetic strictly-restricted profile for the hard-exclusion trust check. */
export const DINER_RESTRICTED: OnboardingAnswers = {
  ...DINER_A,
  allergies: ['tree-nut', 'shellfish', 'gluten'],
  allergiesNone: false,
  dietary: ['vegetarian'],
  dietaryNone: false,
};
