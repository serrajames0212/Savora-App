/**
 * Strict dietary constraints. Applied before ranking and re-checked after any
 * generation or substitution. Never relaxed to improve a score.
 *
 * Three outcomes per text: a known conflict (blocked), an uncertain compound
 * ingredient that might contain the excluded item (blocked under a strict rule,
 * and surfaced as "confirm with the venue" for restaurants), or clear.
 */

/** Allergy / strict exclusion → words that indicate a definite conflict. */
export const ALLERGEN_TERMS: Record<string, string[]> = {
  gluten: ['wheat', 'flour', 'bread', 'breadcrumb', 'panko', 'pasta', 'spaghetti', 'noodle', 'couscous', 'bulgur', 'barley', 'rye', 'spelt', 'semolina', 'farro', 'seitan', 'crouton', 'toast', 'sourdough', 'baguette', 'ciabatta', 'focaccia', 'pita', 'tortilla (flour)', 'beer', 'soy sauce', 'orzo', 'gnocchi', 'brioche', 'pastry', 'filo', 'malt'],
  dairy: ['milk', 'cream', 'butter', 'cheese', 'yogurt', 'yoghurt', 'whey', 'casein', 'ghee', 'kefir', 'crème fraîche', 'creme fraiche', 'mascarpone', 'ricotta', 'parmesan', 'pecorino', 'mozzarella', 'burrata', 'feta', 'halloumi', 'gruyère', 'gruyere', 'cheddar', 'brie', 'labneh', 'paneer'],
  egg: ['egg', 'eggs', 'yolk', 'mayonnaise', 'mayo', 'aioli', 'meringue', 'hollandaise', 'frittata', 'omelette'],
  peanut: ['peanut', 'groundnut', 'satay'],
  'tree-nut': ['almond', 'walnut', 'pecan', 'cashew', 'pistachio', 'hazelnut', 'macadamia', 'brazil nut', 'pine nut', 'praline', 'marzipan', 'frangipane', 'nut butter'],
  sesame: ['sesame', 'tahini', 'gomasio', 'za\'atar', 'zaatar', 'halva'],
  soy: ['soy', 'soya', 'tofu', 'tempeh', 'edamame', 'miso', 'tamari'],
  fish: ['fish', 'salmon', 'tuna', 'cod', 'anchovy', 'anchovies', 'sardine', 'mackerel', 'trout', 'sea bass', 'bream', 'halibut', 'bonito', 'dashi', 'fish sauce', 'bottarga'],
  shellfish: ['shrimp', 'prawn', 'crab', 'lobster', 'langoustine', 'crayfish', 'scallop', 'mussel', 'clam', 'oyster', 'squid', 'octopus', 'cuttlefish'],
  mustard: ['mustard', 'dijon'],
  celery: ['celery', 'celeriac'],
};

/** Compound ingredients that may hide an allergen unless the recipe specifies otherwise. */
export const MAY_CONTAIN: Record<string, string[]> = {
  pesto: ['tree-nut', 'dairy'],
  'curry paste': ['shellfish', 'fish'],
  'worcestershire': ['fish'],
  'caesar': ['fish', 'egg', 'dairy'],
  stock: ['celery'],
  broth: ['celery'],
  'stock cube': ['celery', 'gluten'],
  'hoisin': ['soy', 'gluten', 'sesame'],
  'oyster sauce': ['shellfish'],
  'xo sauce': ['shellfish', 'fish'],
  'harissa': [],
  'dukkah': ['tree-nut', 'sesame'],
  'garam masala': [],
  'mole': ['tree-nut', 'sesame', 'peanut'],
  'romesco': ['tree-nut', 'gluten'],
  'tartare sauce': ['egg', 'mustard'],
  'remoulade': ['egg', 'mustard'],
  'salad dressing': ['mustard', 'egg'],
  'vinaigrette': ['mustard'],
  'sausage': ['gluten'],
  // Many miso and corn-tortilla products contain wheat or barley unless certified gluten-free.
  'miso': ['gluten'],
  'kimchi': ['fish', 'shellfish'],
  'corn tortilla': ['gluten'],
};

const ANIMAL = ['meat', 'chicken', 'beef', 'pork', 'lamb', 'veal', 'turkey', 'duck', 'goose', 'venison', 'rabbit', 'bacon', 'pancetta', 'prosciutto', 'ham', 'chorizo', 'salami', 'sausage', 'nduja', 'lard', 'tallow', 'suet', 'gelatin', 'gelatine', 'bone marrow', 'chicken stock', 'beef stock', 'steak', 'sirloin', 'ribeye', 'rib-eye', 'rump', 'brisket', 'short rib', 'oxtail', 'mince', 'meatball', 'kofta', 'pork belly', 'liver', 'kidney', 'offal', 'pâté', 'pate', 'foie gras', 'guanciale', 'speck', 'bresaola', 'mutton', 'goat', 'quail', 'pheasant', 'pigeon', 'bone broth', 'drippings', 'dripping', 'schmaltz'];

export const DIETARY_TERMS: Record<string, string[]> = {
  // Traditional parmesan/pecorino use animal rennet; most kimchi contains fish sauce or salted shrimp.
  vegetarian: [...ANIMAL, ...ALLERGEN_TERMS.fish, ...ALLERGEN_TERMS.shellfish, 'parmesan', 'parmigiano', 'pecorino', 'grana padano', 'gorgonzola', 'kimchi'],
  vegan: [...ANIMAL, ...ALLERGEN_TERMS.fish, ...ALLERGEN_TERMS.shellfish, ...ALLERGEN_TERMS.dairy, ...ALLERGEN_TERMS.egg, 'honey', 'kimchi'],
  pescatarian: ANIMAL,
  halal: ['pork', 'bacon', 'pancetta', 'prosciutto', 'ham', 'chorizo', 'salami', 'lard', 'gelatin', 'gelatine', 'wine', 'beer', 'rum', 'brandy', 'vodka', 'whisky', 'whiskey', 'sake', 'mirin', 'cognac', 'marsala', 'sherry', 'cider'],
  kosher: ['pork', 'bacon', 'pancetta', 'prosciutto', 'ham', 'lard', ...ALLERGEN_TERMS.shellfish],
  'no-pork': ['pork', 'bacon', 'pancetta', 'prosciutto', 'ham', 'chorizo', 'salami', 'lard', 'nduja'],
  'no-alcohol': ['wine', 'beer', 'rum', 'brandy', 'vodka', 'whisky', 'whiskey', 'sake', 'mirin', 'cognac', 'marsala', 'sherry', 'vermouth', 'cider'],
  // legacy slugs from the original onboarding
  'gluten-free': ALLERGEN_TERMS.gluten,
  'dairy-free': ALLERGEN_TERMS.dairy,
  'nut-free': [...ALLERGEN_TERMS['tree-nut'], ...ALLERGEN_TERMS.peanut],
  'shellfish-free': ALLERGEN_TERMS.shellfish,
};

/** Phrases that explicitly neutralise a term (e.g. "gluten-free bread", "vegan butter"). */
const SAFE_QUALIFIERS = /\b(gluten[- ]free|dairy[- ]free|egg[- ]free|nut[- ]free|vegan|plant[- ]based|alcohol[- ]free|non[- ]alcoholic|vegetable stock|veg stock)\b/;

export interface ConstraintProfile {
  allergies: string[];
  dietary: string[];
  dislikes: string[];
}

export interface Violation {
  rule: string;
  term: string;
  where: string;
  severity: 'conflict' | 'uncertain' | 'dislike';
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function termHit(text: string, term: string): boolean {
  const re = new RegExp(`(^|[^a-zà-ÿ])${escapeRe(term)}(e?s)?([^a-zà-ÿ]|$)`, 'i');
  return re.test(text);
}

function qualifiedSafe(text: string, rule: string): boolean {
  const m = text.match(SAFE_QUALIFIERS);
  if (!m) return false;
  const q = m[0].toLowerCase();
  if (q.startsWith('vegan') || q.startsWith('plant')) return ['dairy', 'egg', 'vegan', 'vegetarian', 'dairy-free'].includes(rule);
  if (q.startsWith('vegetable') || q.startsWith('veg ')) return ['vegetarian', 'vegan', 'pescatarian'].includes(rule);
  if (q.startsWith('alcohol') || q.startsWith('non')) return ['halal', 'no-alcohol'].includes(rule);
  return q.startsWith(rule.replace('-free', '').replace('tree-', ''));
}

/** Checks any number of labelled text fragments against the profile. */
export function checkTexts(fragments: { where: string; text: string }[], p: ConstraintProfile): Violation[] {
  const out: Violation[] = [];
  const rules: { rule: string; terms: string[]; strict: boolean }[] = [
    ...p.allergies.map((a) => ({ rule: a, terms: ALLERGEN_TERMS[a] ?? [a], strict: true })),
    ...p.dietary.map((d) => ({ rule: d, terms: DIETARY_TERMS[d] ?? [], strict: true })),
  ];
  for (const f of fragments) {
    const text = (f.text ?? '').toLowerCase();
    if (!text.trim()) continue;
    for (const r of rules) {
      for (const t of r.terms) {
        if (termHit(text, t) && !qualifiedSafe(text, r.rule)) {
          out.push({ rule: r.rule, term: t, where: f.where, severity: 'conflict' });
          break;
        }
      }
      for (const [compound, hides] of Object.entries(MAY_CONTAIN)) {
        if (!termHit(text, compound)) continue;
        const allergyHit = hides.some((h) => p.allergies.includes(h));
        const dietaryHit =
          (compound === 'stock' || compound === 'broth') &&
          p.dietary.some((d) => ['vegetarian', 'vegan'].includes(d)) &&
          !/vegetable|veg |mushroom|kombu/.test(text);
        if ((allergyHit && hides.includes(r.rule)) || (dietaryHit && ['vegetarian', 'vegan'].includes(r.rule))) {
          out.push({ rule: r.rule, term: compound, where: f.where, severity: 'uncertain' });
        }
      }
    }
    for (const d of p.dislikes) {
      if (d && termHit(text, d.toLowerCase())) out.push({ rule: 'dislike', term: d, where: f.where, severity: 'dislike' });
    }
  }
  // de-duplicate
  const seen = new Set<string>();
  return out.filter((v) => {
    const k = `${v.rule}|${v.term}|${v.where}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export interface RecipeLike {
  title?: string;
  ingredients: { name: string; note?: string | null; group?: string | null }[];
  steps?: { instruction: string }[];
  substitutions?: { original: string; substitute: string; note?: string | null }[];
  garnish?: string | null;
  platingSuggestion?: string | null;
  pairingSuggestion?: string | null;
}

export function checkRecipe(r: RecipeLike, p: ConstraintProfile): Violation[] {
  const fragments: { where: string; text: string }[] = [];
  if (r.title) fragments.push({ where: 'title', text: r.title });
  r.ingredients.forEach((i, idx) => fragments.push({ where: `ingredient ${idx + 1} (${i.name})`, text: `${i.name} ${i.note ?? ''}` }));
  (r.steps ?? []).forEach((s, idx) => fragments.push({ where: `step ${idx + 1}`, text: s.instruction }));
  (r.substitutions ?? []).forEach((s, idx) => fragments.push({ where: `substitution ${idx + 1}`, text: `${s.substitute} ${s.note ?? ''}` }));
  if (r.garnish) fragments.push({ where: 'garnish', text: r.garnish });
  if (r.platingSuggestion) fragments.push({ where: 'plating', text: r.platingSuggestion });
  // Drinks pairings are suggestions; alcohol is still checked for halal / no-alcohol.
  if (r.pairingSuggestion) fragments.push({ where: 'pairing', text: r.pairingSuggestion });
  return checkTexts(fragments, p);
}

/** Hard constraints = conflicts or uncertain items. Dislikes are soft (avoid, don't block). */
export const isBlocking = (v: Violation) => v.severity === 'conflict' || v.severity === 'uncertain';
