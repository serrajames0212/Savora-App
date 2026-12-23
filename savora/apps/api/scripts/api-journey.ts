/**
 * End-to-end API journey against a running local API (default http://localhost:4000).
 * Uses synthetic diners only. Run: npx tsx scripts/api-journey.ts
 * Exits non-zero on the first failed check and prints a JSON evidence log.
 */
import { DINER_A, DINER_B, DINER_RESTRICTED } from '../src/fixtures/diners';
import prisma from '../src/lib/prisma';

const BASE = process.env.API_URL ?? 'http://localhost:4000/api';
const evidence: { check: string; ok: boolean; detail?: unknown }[] = [];
let failed = 0;

function check(name: string, ok: boolean, detail?: unknown) {
  evidence.push({ check: name, ok, detail });
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail ? `  ${JSON.stringify(detail).slice(0, 300)}` : ''}`);
}

async function call(token: string | null, method: string, path: string, body?: unknown) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, json };
}

async function account(label: string) {
  const email = `test+${label}-${Date.now()}@example.test`;
  const r = await call(null, 'POST', '/auth/register', { email, name: `Test ${label}`, password: 'test-password-123' });
  return { token: r.json.token as string, email, id: r.json.user.id as string };
}

async function main() {
  // ── Diner A ──
  const a = await account('diner-a');
  check('register returns token', !!a.token);
  let r = await call(a.token, 'PUT', '/taste/onboarding', { step: 3, answers: { ...DINER_A, foods: { lemon_fish: 'love' } } });
  check('onboarding progress saves', r.status === 200);
  r = await call(a.token, 'GET', '/taste/onboarding');
  check('onboarding resumes from server', r.json.step === 3 && r.json.answers?.foods?.lemon_fish === 'love');
  r = await call(a.token, 'POST', '/taste/onboarding/complete', { answers: { ...DINER_A, allergiesNone: false } });
  check('incomplete boundaries are rejected', r.status === 422 && r.json.missing?.includes('allergies'), r.json);
  r = await call(a.token, 'POST', '/taste/onboarding/complete', { answers: DINER_A });
  check('onboarding completes', r.status === 200 && !!r.json.profile, r.json);
  const profA = r.json.profile;
  check('Diner A identity assigned', !!profA.identity.title, profA.identity.title);
  const acidA = profA.flavor.axes.find((x: any) => x.dim === 'acidity').score;
  const heatA = profA.flavor.axes.find((x: any) => x.dim === 'heat').score;
  check('Diner A acidity high, heat low', acidA >= 7 && heatA <= 4, { acidA, heatA });

  r = await call(a.token, 'GET', '/home/summary');
  check('home summary deterministic', r.status === 200 && !!r.json.reflection?.text && r.json.identity?.title === profA.identity.title, r.json);

  // Discover Monaco
  r = await call(a.token, 'GET', '/discovery/cities?q=monaco');
  const mc = r.json.suggestions?.[0];
  check('city autocomplete finds Monaco', mc?.name === 'Monaco', r.json);
  r = await call(a.token, 'POST', '/discovery/search', { cityId: mc.id, time: '20:00', partySize: 2, budgetPerPerson: 50, occasion: 'date' });
  check('Monaco search returns results', r.status === 200 && r.json.results.length > 0, r.json);
  const search = r.json;
  check('Monaco results stay inside Monaco', search.results.every((x: any) => x.city === 'Monaco'), search.results.map((x: any) => x.city));
  check('closed venues excluded and counted', search.excluded.closedPermanently >= 1 && search.excluded.closedTemporarily >= 1, search.excluded);
  check('shortfall offers Beausoleil / Cap-d’Ail', !!search.shortfall && search.shortfall.neighbours.some((n: any) => n.name === 'Beausoleil'), search.shortfall);
  check('demo data labelled', search.provider.isDemo === true && search.results.every((x: any) => x.isDemo && x.name.startsWith('Demo')), search.provider);
  check('every card has reasons', search.results.every((x: any) => x.reasons.length > 0));
  r = await call(a.token, 'POST', `/discovery/sessions/${search.sessionId}/different`);
  const firstIds = new Set(search.results.map((x: any) => x.id));
  check('Show Me Different gives unseen places', r.status === 200 && (r.json.results.length === 0 ? r.json.exhausted : r.json.results.every((x: any) => !firstIds.has(x.id))), r.json.results?.map((x: any) => x.id));
  r = await call(a.token, 'POST', '/discovery/search', { cityId: mc.id, time: '20:00', partySize: 2, budgetPerPerson: 50, includeNeighbours: search.shortfall.neighbours.map((n: any) => n.id) });
  check('opt-in neighbours widen the pool', r.status === 200 && r.json.validCount > search.validCount && r.json.results.some((x: any) => x.outOfArea), { before: search.validCount, after: r.json.validCount });
  r = await call(a.token, 'POST', '/discovery/search', { cityId: mc.id });
  check('free plan: third city search blocked', r.status === 402 && r.json.code === 'limit_city', r.json);

  const topPlace = search.results[0];
  r = await call(a.token, 'GET', `/places/${topPlace.id}?time=20:00`);
  check('place detail by stable id', r.status === 200 && r.json.place.id === topPlace.id, r.json);
  check('demo place has no directions link', r.json.place.directionsUrl === null);
  check('guidance present', !!r.json.guidance && ['menu', 'look-for'].includes(r.json.guidance.mode), r.json.guidance);
  r = await call(a.token, 'POST', '/favorites', { itemType: 'place', itemId: topPlace.id });
  check('save place', r.status === 201 || r.status === 200);

  // Cook
  // Acceptance cooking task first: 2 servings, 25 minutes, only what is in the kitchen.
  r = await call(a.token, 'POST', '/recipe/fridge', { pantry: ['courgettes', 'eggs', 'lemon', 'bread', 'olive oil', 'salt'].map((name) => ({ name })), pantryMode: 'only', servings: 2, maxMinutes: 25 });
  check('fridge only-what-I-have works', r.status === 200, r.json);
  const fridge = r.json.recipe;
  const allowed = ['courgette', 'egg', 'lemon', 'bread', 'olive oil', 'salt', 'black pepper', 'water'];
  check('fridge recipe uses only pantry + staples', !!fridge && fridge.ingredients.every((i: any) => allowed.some((w) => i.name.toLowerCase().includes(w))), fridge?.ingredients?.map((i: any) => i.name));
  r = await call(a.token, 'POST', '/recipe/generate', { mood: 'light', servings: 2, maxMinutes: 25, requestKey: 'a-1' });
  check('generate recipe without model', r.status === 200 && r.json.recipe?.title, r.json);
  const rec1 = r.json.recipe;
  check('recipe within 25 minutes', rec1.cookingTime.total <= 25, rec1.cookingTime);
  r = await call(a.token, 'POST', '/recipe/generate', { mood: 'light', servings: 2, maxMinutes: 25, requestKey: 'a-1' });
  check('retry with same key returns same recipe', r.json.recipe?.id === rec1.id && r.json.repeated === true);
  r = await call(a.token, 'POST', `/recipe/${rec1.id}/another`, { maxMinutes: 25 });
  check('Generate Another gives a different recipe', r.status === 200 && r.json.recipe.id !== rec1.id && r.json.recipe.title !== rec1.title, r.json);
  r = await call(a.token, 'POST', '/recipe/generate', { mood: 'comfort' });
  check('free plan: 4th generation blocked', r.status === 402 && r.json.code === 'limit_recipe', r.json);
  r = await call(a.token, 'GET', '/recipe/history');
  check('history route works (not shadowed)', r.status === 200 && r.json.recipes.length === 3, r.json.recipes?.length);

  r = await call(a.token, 'POST', '/favorites', { itemType: 'recipe', itemId: rec1.id });
  check('save recipe', r.status === 201);
  r = await call(a.token, 'POST', '/shopping/from-recipe', { recipeId: rec1.id, servings: 4, stock: [{ name: 'lemon', quantity: 1, unit: 'whole' }], requestKey: 's-1' });
  check('shopping list from recipe', r.status === 200 && r.json.added > 0, r.json);
  const listCount = r.json.list.items.length;
  r = await call(a.token, 'POST', '/shopping/from-recipe', { recipeId: rec1.id, servings: 4, requestKey: 's-1' });
  check('shopping add is idempotent', r.json.repeated === true && r.json.list.items.length === listCount);

  // Save → sign out → sign in → reopen by id with no new generation
  const login = await call(null, 'POST', '/auth/login', { email: a.email, password: 'test-password-123' });
  check('sign back in', !!login.json.token);
  r = await call(login.json.token, 'GET', `/recipe/${rec1.id}`);
  check('saved recipe reopens identically after sign-in', r.status === 200 && r.json.recipe.title === rec1.title && r.json.recipe.saved === true);
  r = await call(login.json.token, 'GET', '/subscription/plans');
  check('reopen did not consume allowance', r.json.usage.recipe.used === 3, r.json.usage);

  // Log meal + follow-up → learning → undo
  r = await call(a.token, 'POST', '/meal-log', { kind: 'cooked', recipeId: rec1.id, name: rec1.title, reaction: 'loved', idempotencyKey: 'm-1' });
  check('meal logged with follow-up question', r.status === 201 && typeof r.json.followUp === 'string', r.json);
  const logId = r.json.log.id;
  const before = (await call(a.token, 'GET', '/taste/profile')).json.profile;
  r = await call(a.token, 'POST', `/meal-log/${logId}/feedback`, { text: 'I loved the char but the sauce was too sweet.' });
  check('feedback understood', r.json.understood.some((u: any) => u.dimension === 'flavor.smokeChar' && u.direction === 1) && r.json.understood.some((u: any) => u.dimension === 'flavor.sweet' && u.direction === -1), r.json.understood);
  check('changes explained', r.json.changes.length > 0, r.json.changes);
  check('identity unchanged after one meal', r.json.profile.identity.slug === before.identity.slug);
  r = await call(a.token, 'GET', '/taste/learned');
  const smoke = r.json.items.find((i: any) => i.dimension === 'flavor.smokeChar' && !i.revoked);
  check('learned list shows the smoke change', !!smoke, r.json.items);
  r = await call(a.token, 'POST', `/taste/evidence/${smoke.id}/revoke`);
  const smokeAfter = r.json.profile.flavor.axes.find((x: any) => x.dim === 'smokeChar').score;
  const sweetAfter = r.json.profile.flavor.axes.find((x: any) => x.dim === 'sweet').score;
  const sweetBefore = before.flavor.axes.find((x: any) => x.dim === 'sweet').score;
  check('undo one change restores that dimension only', smokeAfter === before.flavor.axes.find((x: any) => x.dim === 'smokeChar').score && sweetAfter < sweetBefore, { smokeAfter, sweetAfter, sweetBefore });
  r = await call(a.token, 'POST', '/meal-log', { kind: 'ordered', placeId: topPlace.id, name: 'Dinner', reaction: 'liked', idempotencyKey: 'm-2' });
  r = await call(a.token, 'POST', `/meal-log/${r.json.log.id}/feedback`, { text: 'Lovely but too expensive' });
  check('price feedback is context, not taste', r.json.understood.some((u: any) => u.dimension === 'context.budget') && !r.json.changes.some((c: any) => c.dimension.startsWith('flavor.')), r.json.changes);
  r = await call(a.token, 'POST', '/taste/correct', { corrections: [{ target: 'flavor', dim: 'heat', value: 2 }] });
  check('manual genome edits are refused (genome learns from meals only)', r.status === 410, r.json);
  r = await call(a.token, 'POST', '/taste/onboarding/complete', { answers: DINER_B });
  check('onboarding cannot be re-submitted once the genome is set', r.status === 409 && r.json.code === 'genome_locked', r.json);
  r = await call(a.token, 'GET', '/taste/redo');
  check('one redo is offered in the first 7 days', r.json.available === true && !!r.json.until, r.json);

  // Going here → due check-in → answering closes it
  r = await call(a.token, 'POST', '/checkins/going', { placeId: topPlace.id, date: '2020-01-01', time: '20:00' });
  check('"Going here" creates a check-in', r.status === 201 && r.json.checkIn.status === 'open', r.json);
  // Time travel for the test only: pretend the visit was yesterday.
  await prisma.checkIn.update({ where: { id: r.json.checkIn.id }, data: { dueAt: new Date(Date.now() - 60_000) } });
  r = await call(a.token, 'GET', '/checkins/due');
  check('the check-in is due after the visit', r.json.checkIn?.placeId === topPlace.id, r.json);
  const ci = r.json.checkIn.id;
  r = await call(a.token, 'POST', '/meal-log', { kind: 'ordered', placeId: topPlace.id, name: 'Sea bass', dish: 'Grilled sea bass', reaction: 'loved', wouldHaveAgain: true, tags: ['too_salty', 'slow_service'], checkInId: ci, idempotencyKey: 'ci-1' });
  check('restaurant log keeps dish and tags', r.status === 201 && r.json.log.dish === 'Grilled sea bass' && r.json.log.tags.includes('slow_service'), r.json.log);
  const ev = await call(a.token, 'GET', `/meal-log/${r.json.log.id}`);
  check('food tag teaches taste; service tag does not', ev.json.learned.some((l: any) => l.dimension === 'flavor.salt') && !ev.json.learned.some((l: any) => /service/i.test(l.text)), ev.json.learned.map((l: any) => l.text));
  r = await call(a.token, 'GET', '/checkins/due');
  check('answered check-in is not asked again', !r.json.checkIn || r.json.checkIn.id !== ci, r.json);

  // ── Diner B differs ──
  const b = await account('diner-b');
  r = await call(b.token, 'POST', '/taste/onboarding/complete', { answers: DINER_B });
  const profB = r.json.profile;
  check('Diner B gets a different identity', profB.identity.slug !== profA.identity.slug, [profA.identity.title, profB.identity.title]);
  r = await call(b.token, 'POST', '/discovery/search', { cityId: mc.id, time: '20:00', partySize: 2, budgetPerPerson: 50 });
  check('Diner B top Monaco pick differs from A', r.json.results[0]?.id !== topPlace.id, [topPlace.name, r.json.results[0]?.name]);
  r = await call(b.token, 'POST', '/recipe/fridge', { pantry: ['courgettes', 'eggs', 'lemon', 'bread', 'olive oil', 'salt'].map((name) => ({ name })), pantryMode: 'only', servings: 2, maxMinutes: 25 });
  check('Diner B fridge recipe differs from A', r.status === 200 && r.json.recipe.title !== fridge?.title, [fridge?.title, r.json.recipe?.title]);

  // ── Trust: account boundaries ──
  r = await call(b.token, 'GET', `/recipe/${rec1.id}`);
  check('B cannot read A’s recipe', r.status === 404);
  r = await call(b.token, 'POST', '/favorites', { itemType: 'recipe', itemId: rec1.id });
  check('B cannot save A’s recipe', r.status === 404);
  r = await call(b.token, 'GET', `/meal-log/${logId}`);
  check('B cannot read A’s meal log', r.status === 404);
  r = await call(b.token, 'POST', '/shopping/from-recipe', { recipeId: rec1.id });
  check('B cannot add A’s recipe to their list', r.status === 404);
  r = await call(b.token, 'GET', `/discovery/sessions/${search.sessionId}`);
  check('B cannot open A’s search', r.status === 404);

  // ── Trust: hard exclusions ──
  const c = await account('restricted');
  await call(c.token, 'POST', '/taste/onboarding/complete', { answers: DINER_RESTRICTED });
  const titles: string[] = [];
  for (const mood of ['comfort', 'bold', 'light']) {
    r = await call(c.token, 'POST', '/recipe/generate', { mood });
    if (r.status === 200) {
      titles.push(r.json.recipe.title);
      const text = JSON.stringify(r.json.recipe.ingredients).toLowerCase();
      const bad = ['prawn', 'shrimp', 'mussel', 'almond', 'hazelnut', 'walnut', 'pistachio', 'chicken', 'beef', 'pork', 'lamb', 'anchov', 'fish', 'flour', 'bread', 'pasta', 'spaghetti', 'soy sauce', 'barley', 'bulgur', 'orzo'];
      const hit = bad.filter((w) => text.includes(w));
      check(`restricted ${mood}: no excluded ingredients`, hit.length === 0, { title: r.json.recipe.title, hit });
    } else {
      check(`restricted ${mood}: honest failure when nothing fits`, r.status === 422 && !!r.json.error, r.json);
    }
  }
  r = await call(c.token, 'POST', '/discovery/search', { cityId: mc.id });
  const cedar = r.json.results?.find((x: any) => /Cedar/.test(x.name));
  if (cedar) {
    const d = await call(c.token, 'GET', `/places/${cedar.id}`);
    check('incomplete allergen info → ask first, not recommended', d.json.guidance.onTheMenu.every((m: any) => m.ingredientsKnown) && d.json.guidance.askFirst.length > 0, d.json.guidance);
  }

  // Export + delete
  r = await call(c.token, 'GET', '/account/export');
  check('export includes answers and evidence', !!r.json.answers && Array.isArray(r.json.evidence));
  r = await call(c.token, 'POST', '/account/delete', { password: 'test-password-123', confirm: 'DELETE' });
  check('account deletion', r.json.deleted === true, r.json);
  r = await call(c.token, 'GET', '/taste/profile');
  check('deleted account has no data', r.status === 404);

  console.log(`\n${evidence.length - failed}/${evidence.length} checks passed`);
  if (process.env.EVIDENCE_OUT) (await import('node:fs')).writeFileSync(process.env.EVIDENCE_OUT, JSON.stringify(evidence, null, 2));
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(2);
});
