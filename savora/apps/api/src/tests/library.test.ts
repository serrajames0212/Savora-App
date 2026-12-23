import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LIBRARY } from '../services/recipe/library';
import { validateRecipe } from '../services/recipe/validate';
import { scaleRecipe } from '../services/recipe/pantry';

const none = { allergies: [], dietary: [], dislikes: [] };

test('every library recipe passes structural validation with no constraints', () => {
  for (const r of LIBRARY) {
    const v = validateRecipe(r, { constraints: none });
    assert.deepEqual(v.problems, [], `${r.libraryId}: ${v.problems.join('; ')}`);
  }
});

test('library recipes still validate when scaled to 4 and 1 servings', () => {
  for (const r of LIBRARY) {
    for (const n of [1, 4]) {
      const v = validateRecipe(scaleRecipe(r, n), { constraints: none });
      assert.equal(v.ok, true, `${r.libraryId} x${n}: ${v.problems.join('; ')}`);
    }
  }
});

test('library ids and titles are unique', () => {
  assert.equal(new Set(LIBRARY.map((r) => r.libraryId)).size, LIBRARY.length);
  assert.equal(new Set(LIBRARY.map((r) => r.title)).size, LIBRARY.length);
});

test('vegetarian boundary blocks every meat, fish, rennet-cheese and kimchi recipe in the library', async () => {
  const { checkRecipe, isBlocking } = await import('../services/dietary/constraints');
  const allowed = LIBRARY.filter((r) => !checkRecipe(r as never, { allergies: [], dietary: ['vegetarian'], dislikes: [] }).some(isBlocking)).map((r) => r.title.toLowerCase());
  for (const t of allowed) assert.ok(!/steak|beef|lamb|chicken|pork|salmon|bass|prawn|mussel|anchovy|parmesan|cacio|kimchi/.test(t), `vegetarian allowed: ${t}`);
  assert.ok(allowed.length >= 8, 'still leaves real choice');
});
