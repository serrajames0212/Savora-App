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
