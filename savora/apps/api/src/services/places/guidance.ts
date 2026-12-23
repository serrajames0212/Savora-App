/**
 * What to order. Two clearly different modes:
 *  - "On the menu": only when the venue has a traceable menu source.
 *  - "What to look for": styles of preparation and questions for the server,
 *    never presented as dishes the restaurant sells.
 * Allergen safety is never inferred from a dish name or cuisine.
 */
import { CUISINE_FLAVOR_PRIOR, FLAVOR_DIMS, FLAVOR_LABEL, type FlavorDim } from '../taste/dimensions';
import type { ComputedProfile } from '../taste/profile';
import { rankDish } from '../taste/ranking';
import { checkTexts, isBlocking, type ConstraintProfile } from '../dietary/constraints';
import type { MenuItem } from './types';

const LOOK_FOR: Partial<Record<FlavorDim, { look: string; ask: string }>> = {
  acidity: { look: 'something finished with citrus, vinegar or a pickle', ask: 'Which dishes are finished with citrus or something pickled?' },
  mineralClean: { look: 'raw or lightly cooked fish, clear broths, simply dressed vegetables', ask: 'What is the lightest, cleanest dish tonight?' },
  umami: { look: 'aged cheese, mushrooms, slow-cooked stocks or miso', ask: 'Which dish has the deepest savoury flavour?' },
  smokeChar: { look: 'anything from the grill, wood oven or charcoal', ask: 'What comes off the grill tonight?' },
  richness: { look: 'braises, butter sauces and slow-cooked meats', ask: 'Which dish is the richest on the menu?' },
  aromaticSpice: { look: 'dishes built on warm spices like cumin, cardamom or cinnamon', ask: 'Which dishes are spiced without being hot?' },
  heat: { look: 'dishes made with fresh chilli or chilli oil', ask: 'Which dish has the most chilli heat?' },
  fermentation: { look: 'house pickles, ferments and aged ingredients', ask: 'Do you make any pickles or ferments in house?' },
  aromaticIntensity: { look: 'herb-heavy dishes and fresh salsas', ask: 'Which dishes use the most fresh herbs?' },
  salt: { look: 'cured meats, capers, anchovy and salty snacks', ask: 'What are the best salty snacks to start with?' },
  bitter: { look: 'bitter leaves, charred greens or an amaro to finish', ask: 'Do you have bitter leaves or a digestif?' },
  sweet: { look: 'caramelised and glazed dishes', ask: 'Which dishes have a sweet glaze?' },
};

export interface Guidance {
  mode: 'menu' | 'look-for';
  menuSource: string | null;
  onTheMenu: { name: string; description?: string; fit: string; reasons: string[]; tradeOff: string | null; ingredientsKnown: boolean }[];
  askFirst: { name: string; reason: string }[];
  lookFor: { text: string; because: string }[];
  questionsForServer: string[];
  dietaryNote: string | null;
}

export function venueGuidance(
  cuisine: string | null,
  menu: { source: string; items: MenuItem[] } | null,
  p: ComputedProfile,
  c: ConstraintProfile
): Guidance {
  const hasStrict = c.allergies.length > 0 || c.dietary.length > 0;
  const dietaryNote = hasStrict
    ? `We cannot verify ingredients or cross-contact for this venue. Tell your server about ${[...c.allergies.map((a) => `${a} allergy`), ...c.dietary].join(', ')} before ordering.`
    : null;

  if (menu && menu.items.length) {
    const onTheMenu: Guidance['onTheMenu'] = [];
    const askFirst: Guidance['askFirst'] = [];
    for (const item of menu.items) {
      if (hasStrict) {
        if (!item.ingredients || !item.allergenInfoComplete) {
          askFirst.push({ name: item.name, reason: 'Ingredient or allergen information is incomplete. Ask the venue before ordering.' });
          continue;
        }
        const v = checkTexts([{ where: item.name, text: `${item.name} ${item.ingredients.join(' ')}` }], c).filter(isBlocking);
        if (v.length) continue; // known conflict: never recommended
      }
      const r = rankDish({ id: item.name, title: item.name, flavor: item.flavor as Partial<Record<FlavorDim, number>>, textures: item.textures, techniques: item.techniques, moods: [], totalMinutes: null, difficulty: null }, p, {});
      onTheMenu.push({ name: item.name, description: item.description, fit: r.fit, reasons: r.reasons.map((x) => x.text), tradeOff: r.tradeOff, ingredientsKnown: !!item.ingredients });
    }
    onTheMenu.sort((a, b) => order(a.fit) - order(b.fit));
    return { mode: 'menu', menuSource: menu.source, onTheMenu, askFirst, lookFor: [], questionsForServer: [], dietaryNote };
  }

  // No menu: describe what to look for, never name dishes as if sold here.
  const prior = (cuisine && CUISINE_FLAVOR_PRIOR[cuisine]) || {};
  const liked = FLAVOR_DIMS.filter((d) => p.confidence[d] >= 0.25 && p.flavor[d] >= 65).sort((a, b) => (prior[b] ?? 0) + p.flavor[b] / 100 - ((prior[a] ?? 0) + p.flavor[a] / 100));
  const avoided = FLAVOR_DIMS.filter((d) => p.confidence[d] >= 0.25 && p.flavor[d] <= 35);
  const lookFor = liked.slice(0, 3).filter((d) => LOOK_FOR[d]).map((d) => ({ text: `Look for ${LOOK_FOR[d]!.look}.`, because: `You rate ${FLAVOR_LABEL[d].toLowerCase()} highly.` }));
  const questionsForServer = liked.slice(0, 2).filter((d) => LOOK_FOR[d]).map((d) => LOOK_FOR[d]!.ask);
  if (avoided[0] && LOOK_FOR[avoided[0]]) questionsForServer.push(`Which dishes avoid ${FLAVOR_LABEL[avoided[0]].toLowerCase()}?`);
  return { mode: 'look-for', menuSource: null, onTheMenu: [], askFirst: [], lookFor, questionsForServer, dietaryNote };
}

const order = (fit: string) => ['Strong fit', 'Good fit', 'Promising', 'Worth a look'].indexOf(fit);
