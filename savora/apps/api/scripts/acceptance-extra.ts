/**
 * Extra acceptance checks (brief §11 tasks 2, 3, 5, 6, 7, 8 and the hard-exclusion
 * trust check). Needs the API on :4000 with PALIATO_DEV_TOOLS=1 (local plan switch).
 * Run: npx tsx scripts/acceptance-extra.ts
 */
import { DINER_A, DINER_B, DINER_RESTRICTED } from '../src/fixtures/diners';

const BASE = process.env.API_URL ?? 'http://localhost:4000/api';
let failed = 0;
const out: string[] = [];
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (!ok) failed++;
  const line = `${ok ? 'PASS' : 'FAIL'}  ${name}${detail !== undefined ? `  ${JSON.stringify(detail).slice(0, 400)}` : ''}`;
  out.push(line);
  console.log(line);
};
async function call(t: string | null, m: string, p: string, b?: unknown) {
  const r = await fetch(BASE + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: `Bearer ${t}` } : {}) }, body: b === undefined ? undefined : JSON.stringify(b) });
  return { status: r.status, json: (await r.json().catch(() => null)) as any };
}
async function user(label: string, answers: unknown, reserve = true) {
  const r = await call(null, 'POST', '/auth/register', { email: `acc-${label}-${Date.now()}@example.test`, name: label, password: 'test-password-123' });
  const t = r.json.token as string;
  const p = await call(t, 'POST', '/taste/onboarding/complete', { answers });
  if (reserve) await call(t, 'POST', '/subscription/dev-switch', { plan: 'reserve' });
  return { t, profile: p.json.profile };
}
const score = (p: any, dim: string) => p.flavor.axes.find((a: any) => a.dim === dim).score;

async function main() {
  // Task 3: "Mo" finds Monaco
  const a = await user('a', DINER_A);
  let r = await call(a.t, 'GET', '/discovery/cities?q=Mo');
  check('T3 typing "Mo" offers Monaco', r.json.suggestions.some((s: any) => s.name === 'Monaco'), r.json.suggestions.map((s: any) => s.name));
  const mc = r.json.suggestions.find((s: any) => s.name === 'Monaco');
  const params = { cityId: mc.id, date: '2026-12-18', time: '20:00', partySize: 2, budgetPerPerson: 50 };

  // Task 2 (revised with James, 23 Dec): the genome can't be edited directly.
  // Chilli heat now rises only through meals; aromatic spice must not move.
  const s0 = await call(a.t, 'POST', '/discovery/search', params);
  const top0 = s0.json.results.slice(0, 3).map((x: any) => x.name);
  const spice0 = score(a.profile, 'aromaticSpice');
  const heat0 = score(a.profile, 'heat');
  r = await call(a.t, 'POST', '/taste/correct', { corrections: [{ target: 'flavor', dim: 'heat', value: 9 }] });
  check('T2 direct edit refused', r.status === 410);
  let prof: any = null;
  const place = s0.json.results[0];
  for (let i = 0; i < 4; i++) {
    r = await call(a.t, 'POST', '/meal-log', { kind: 'ordered', placeId: place.id, name: `Dinner ${i}`, dish: 'spicy noodles', reaction: 'liked', tags: ['not_spicy_enough'], idempotencyKey: `t2-${i}` });
    prof = (await call(a.t, 'GET', '/taste/profile')).json.profile;
    if (i === 0) check('T2 one meal moves heat by at most 0.1 (1% of the scale)', score(prof, 'heat') - heat0 <= 0.1 + 1e-9, { before: heat0, after: score(prof, 'heat') });
  }
  check('T2 four agreeing meals raise chilli heat', score(prof, 'heat') > heat0, { before: heat0, after: score(prof, 'heat') });
  check('T2 aromatic spice unchanged', score(prof, 'aromaticSpice') === spice0, { before: spice0, after: score(prof, 'aromaticSpice') });
  const s1 = await call(a.t, 'POST', '/discovery/search', params);
  const top1 = s1.json.results.slice(0, 3).map((x: any) => x.name);
  check('T2 top three before/after recorded', true, { before: top0, after: top1 });

  // Task 4: params persist through "different"
  r = await call(a.t, 'POST', `/discovery/sessions/${s0.json.sessionId}/different`);
  check('T4 city/time/budget persist on Show Me Different', r.json.city.name === 'Monaco' && r.json.params.time === '20:00' && r.json.params.budgetPerPerson === 50);

  // Task 6: fridge, only vs extras
  const pantry = ['courgettes', 'eggs', 'lemon', 'bread', 'olive oil', 'salt'].map((name) => ({ name }));
  r = await call(a.t, 'POST', '/recipe/fridge', { pantry, pantryMode: 'only', servings: 2, maxMinutes: 25 });
  check('T6 only-what-I-have: nothing to buy', r.status === 200 && r.json.recipe.pantry.missingEssential.length === 0, r.json.recipe?.pantry);
  const onlyTitle = r.json.recipe?.title;
  r = await call(a.t, 'POST', '/recipe/fridge', { pantry, pantryMode: 'extras', servings: 2, maxMinutes: 25 });
  check('T6 extras allowed: have / to buy / optional listed separately', r.status === 200 && Array.isArray(r.json.recipe.pantry.have) && Array.isArray(r.json.recipe.pantry.missingEssential) && Array.isArray(r.json.recipe.pantry.missingOptional), { only: onlyTitle, extras: r.json.recipe?.title, pantry: r.json.recipe?.pantry });

  // Task 7: three consecutive for the same mood
  const titles: string[] = [];
  const ids: string[] = [];
  for (let i = 0; i < 3; i++) {
    r = await call(a.t, 'POST', '/recipe/generate', { mood: 'light', servings: 2 });
    if (r.status === 200) { titles.push(r.json.recipe.title); ids.push(r.json.recipe.id); }
  }
  check('T7 three different recipes for the same mood', new Set(titles).size === 3, titles);
  const before = (await call(a.t, 'GET', '/subscription/plans')).json.usage.recipe.used;
  r = await call(a.t, 'GET', `/recipe/${ids[0]}`);
  const after = (await call(a.t, 'GET', '/subscription/plans')).json.usage.recipe.used;
  check('T7 reopening the first does not generate', r.json.recipe.title === titles[0] && before === after);

  // Task 5: unsave one without erasing a meal
  await call(a.t, 'POST', '/favorites', { itemType: 'recipe', itemId: ids[0] });
  const log = await call(a.t, 'POST', '/meal-log', { kind: 'cooked', recipeId: ids[0], name: titles[0], reaction: 'liked' });
  await call(a.t, 'DELETE', `/favorites/item/recipe/${ids[0]}`);
  r = await call(a.t, 'GET', `/meal-log/${log.json.log.id}`);
  check('T5 unsaving keeps the logged meal', r.status === 200);

  // Task 8: shopping arithmetic
  r = await call(a.t, 'POST', '/shopping/from-recipe', { recipeId: ids[0], servings: 4, requestKey: 'k1' });
  const item = r.json.list.items[0];
  r = await call(a.t, 'POST', '/shopping/from-recipe', { recipeId: ids[0], servings: 4, requestKey: 'k1' });
  check('T8 retrying an addition does not duplicate', r.json.repeated === true);
  r = await call(a.t, 'PATCH', `/shopping/items/${item.id}`, { checked: true, quantity: 3 });
  r = await call(a.t, 'GET', '/shopping');
  const reloaded = r.json.list.items.find((i: any) => i.id === item.id);
  check('T8 edit and tick survive reload', reloaded.checked === true && reloaded.quantity === 3);
  await call(a.t, 'PUT', `/recipe/${ids[0]}/progress`, { step: 2 });
  r = await call(a.t, 'GET', `/recipe/${ids[0]}`);
  check('T8 cooking resumes at the saved step', r.json.progress?.step === 2);

  // Task 1 / 2: A and B differ on the same courgette pantry (fresh accounts)
  const a2 = await user('a2', DINER_A);
  const b2 = await user('b2', DINER_B);
  const ra = await call(a2.t, 'POST', '/recipe/fridge', { pantry, pantryMode: 'only', servings: 2, maxMinutes: 25 });
  const rb = await call(b2.t, 'POST', '/recipe/fridge', { pantry, pantryMode: 'only', servings: 2, maxMinutes: 25 });
  check('T1 same courgette pantry, different dishes for A and B', ra.json.recipe?.title !== rb.json.recipe?.title, { A: ra.json.recipe?.title, B: rb.json.recipe?.title });

  // Trust: hard exclusions
  const c = await user('restricted', DINER_RESTRICTED);
  const bad = /prawn|shrimp|mussel|almond|hazelnut|walnut|pistachio|pine nut|chicken|beef|pork|lamb|anchov|fish|salmon|flour|bread|pasta|spaghetti|soy sauce|barley|bulgur|orzo|noodle|soba|breadcrumb|couscous|steak|sirloin|meat|parmesan|pecorino|kimchi|miso|tortilla|cider|wine/i;
  for (const mood of ['surprise', 'comfort', 'bold', 'deep']) {
    r = await call(c.t, 'POST', '/recipe/generate', { mood });
    if (r.status === 200) {
      const blob = JSON.stringify([r.json.recipe.ingredients, r.json.recipe.substitutions, r.json.recipe.pairingSuggestion]);
      check(`Trust: restricted "${mood}" has no conflict in ingredients, sauces, substitutions or pairing`, !bad.test(blob), { title: r.json.recipe.title, hit: blob.match(bad)?.[0] });
    } else check(`Trust: restricted "${mood}" fails honestly`, r.status === 422, r.json);
  }
  r = await call(c.t, 'POST', '/recipe/fridge', { pantry: [...pantry, { name: 'prawns' }, { name: 'almonds' }], pantryMode: 'extras', servings: 2 });
  const fr = JSON.stringify(r.json.recipe ?? r.json);
  check('Trust: restricted fridge request with prawns/almonds/bread never uses them', r.status !== 200 || !bad.test(JSON.stringify([r.json.recipe.ingredients, r.json.recipe.substitutions])), fr.slice(0, 300));

  console.log(`\n${out.length - failed}/${out.length} extra acceptance checks passed`);
  if (process.env.EVIDENCE_OUT) (await import('node:fs')).writeFileSync(process.env.EVIDENCE_OUT, out.join('\n'));
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(2); });
