import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY_ANSWERS } from '@paliato/shared-types';
import { computeProfile, EVIDENCE_WEIGHT, FEEDBACK_POINTS, LEARNING, type EvidenceRow } from '../services/taste/profile';
import { parseFeedback } from '../services/taste/feedback';
import { rankVenue, rankDish, type VenueCandidate } from '../services/taste/ranking';
import { DINER_A, DINER_B } from '../fixtures/diners';

let seq = 0;
const ev = (p: Partial<EvidenceRow>): EvidenceRow => ({
  id: `e${++seq}`, kind: 'feedback', source: 'meal_log', sourceId: 'm1', dimension: 'flavor.smokeChar',
  delta: FEEDBACK_POINTS, weight: EVIDENCE_WEIGHT.feedback, createdAt: new Date(Date.now() + seq * 1000), revokedAt: null, ...p,
});

/** Fixed, clearly fictional candidate set held constant across tests. */
const VENUES: VenueCandidate[] = [
  { id: 'v-sushi', name: 'Test Sushi Counter', cuisine: 'japanese', priceLevel: 2, distanceKm: 0.6, openStatus: 'open', formality: 30, tags: ['counter', 'casual'] },
  { id: 'v-grill', name: 'Test Charcoal Grill', cuisine: 'steakhouse', priceLevel: 2, distanceKm: 0.9, openStatus: 'open', formality: 45, tags: ['lively', 'sharing'] },
  { id: 'v-bistro', name: 'Test Bistro', cuisine: 'french', priceLevel: 2, distanceKm: 0.7, openStatus: 'open', formality: 50, tags: ['intimate', 'wine'] },
  { id: 'v-thai', name: 'Test Thai Kitchen', cuisine: 'thai', priceLevel: 1, distanceKm: 0.8, openStatus: 'open', formality: 20, tags: ['casual'] },
  { id: 'v-indian', name: 'Test Spice Room', cuisine: 'indian', priceLevel: 2, distanceKm: 1.1, openStatus: 'open', formality: 55, tags: ['sharing'] },
  { id: 'v-mexican', name: 'Test Taqueria', cuisine: 'mexican', priceLevel: 1, distanceKm: 1.0, openStatus: 'open', formality: 15, tags: ['casual', 'lively'] },
];
const CTX = { budgetPerPerson: 50, occasion: 'date' };
const top = (answers: typeof DINER_A, evidence: EvidenceRow[] = []) => {
  const p = computeProfile(answers, evidence);
  return VENUES.map((v) => ({ id: v.id, r: rankVenue(v, p, CTX) })).sort((a, b) => b.r.score - a.r.score);
};

test('same answers always produce the same profile (no model involved)', () => {
  assert.deepEqual(computeProfile(DINER_A, []), computeProfile(DINER_A, []));
});

test('skipped answers are unknown, never a strong midpoint preference', () => {
  const p = computeProfile({ ...EMPTY_ANSWERS, foods: { lemon_fish: 'love' } }, []);
  assert.equal(p.confidence.heat, 0);
  assert.ok(p.uncertain.includes('heat'));
  assert.ok(!p.dominant.includes('heat'));
  assert.ok(p.confidence.acidity > 0.4);
});

test('scores stay in range 0..100 even with extreme stated values', () => {
  const p = computeProfile({ ...EMPTY_ANSWERS, fineTune: { salt: 400, sweet: -50 } }, []);
  assert.equal(p.flavor.salt, 100);
  assert.equal(p.flavor.sweet, 0);
});

test('Diner A and Diner B get recognisably different profiles', () => {
  const a = computeProfile(DINER_A, []);
  const b = computeProfile(DINER_B, []);
  assert.ok(a.dominant.includes('acidity') && a.dominant.includes('mineralClean'), `A dominant ${a.dominant}`);
  assert.ok(a.flavor.heat < 40 && a.flavor.sweet < 40, 'A: low chilli, no sugary glazes');
  assert.ok(b.dominant.some((d) => ['smokeChar', 'richness', 'aromaticSpice', 'umami'].includes(d)), `B dominant ${b.dominant}`);
  assert.notEqual(a.identity.slug, b.identity.slug);
  assert.equal(a.textures.crisp > 70, true);
  const topA = top(DINER_A)[0].id;
  const topB = top(DINER_B)[0].id;
  assert.notEqual(topA, topB, 'top restaurant differs for the two diners');
});

test('changing chilli heat only moves heat; aromatic spice stays independent', () => {
  const before = computeProfile(DINER_A, []);
  const after = computeProfile({ ...DINER_A, fineTune: { heat: 90 } }, []);
  assert.ok(after.flavor.heat > before.flavor.heat + 30);
  assert.equal(after.flavor.aromaticSpice, before.flavor.aromaticSpice);
  // Thai and Mexican (heat-forward priors) move up; reasons explain it.
  const rankBefore = top(DINER_A).map((x) => x.id);
  const rankAfter = top({ ...DINER_A, fineTune: { heat: 90 } }).map((x) => x.id);
  assert.ok(rankAfter.indexOf('v-thai') < rankBefore.indexOf('v-thai') || rankAfter.indexOf('v-mexican') < rankBefore.indexOf('v-mexican'));
});

test('parses “I loved the char but the sauce was too sweet.”', () => {
  const s = parseFeedback('I loved the char but the sauce was too sweet.');
  assert.deepEqual(
    s.map((x) => [x.dimension, x.direction]).sort(),
    [['flavor.smokeChar', 1], ['flavor.sweet', -1]].sort()
  );
});

test('price and "not tonight" never become taste', () => {
  const s = parseFeedback('Too expensive, and not tonight really');
  assert.ok(s.every((x) => x.dimension.startsWith('context.')));
  assert.equal(parseFeedback('too rich')[0].dimension, 'flavor.richness');
  assert.equal(parseFeedback('too rich')[0].direction, -1);
});

test('consistent meals change the next ranking on identical candidates, and undoing them reverses exactly', () => {
  const base = DINER_A;
  const before = top(base);
  const evidence = Array.from({ length: 6 }, (_, i) => [
    ev({ sourceId: `meal-${i}`, dimension: 'flavor.smokeChar', delta: FEEDBACK_POINTS }),
    ev({ sourceId: `meal-${i}`, dimension: 'flavor.sweet', delta: -FEEDBACK_POINTS }),
  ]).flat();
  const after = top(base, evidence);
  const grillBefore = before.find((x) => x.id === 'v-grill')!.r.score;
  const grillAfter = after.find((x) => x.id === 'v-grill')!.r.score;
  assert.ok(grillAfter > grillBefore, `grill should rise: ${grillBefore} → ${grillAfter}`);
  // Correction: revoke the evidence → identical to before
  const revoked = evidence.map((e) => ({ ...e, revokedAt: new Date() }));
  assert.deepEqual(top(base, revoked).map((x) => [x.id, x.r.score]), before.map((x) => [x.id, x.r.score]));
});

test('identity needs repeated evidence: one meal cannot change it', () => {
  const p0 = computeProfile(DINER_A, []);
  const oneMeal = Array.from({ length: 4 }, () => ev({ sourceId: 'meal-1', dimension: 'flavor.smokeChar', delta: 40, weight: 1 }));
  const p1 = computeProfile(DINER_A, oneMeal);
  assert.equal(p1.identity.slug, p0.identity.slug);
  assert.ok(p1.flavor.smokeChar > p0.flavor.smokeChar, 'flavour still responds promptly');
});

test('a single disliked meal does not make a cuisine a lifelong dislike', () => {
  const p = computeProfile(DINER_A, [ev({ kind: 'reaction', dimension: 'cuisine.japanese', delta: -100, weight: 1 })]);
  assert.ok(p.cuisines.japanese >= 35);
});

test('venue reasons come from the same components used to rank', () => {
  const p = computeProfile(DINER_A, []);
  const r = rankVenue(VENUES[0], p, CTX);
  assert.ok(r.reasons.length > 0);
  for (const reason of r.reasons) assert.ok(r.components[reason.component] > 0.5, reason.component);
});

test('weak evidence can only be labelled promising', () => {
  const p = computeProfile({ ...EMPTY_ANSWERS }, []);
  const r = rankDish({ id: 'x', title: 'x', flavor: { acidity: 1 }, textures: [], techniques: [], moods: ['light'], totalMinutes: 20, difficulty: 'low' }, p, { mood: 'light', maxMinutes: 25 });
  assert.ok(r.fit === 'Promising' || r.fit === 'Worth a look');
});

test('one meal moves a flavour by at most 1% of the hidden 500-point scale', () => {
  const p0 = computeProfile(DINER_A, []);
  const huge = [ev({ sourceId: 'm1', dimension: 'flavor.salt', delta: 100, weight: 1 })];
  const p1 = computeProfile(DINER_A, huge);
  const moved500 = (p1.flavor.salt - p0.flavor.salt) * (LEARNING.scale / 100);
  assert.ok(moved500 > 0 && moved500 <= LEARNING.maxMovePerMeal + 1e-9, `moved ${moved500} of 500`);
});

test('agreeing meals move further than the same number of mixed meals, and dislikes move down', () => {
  const p0 = computeProfile(DINER_A, []);
  const agree = Array.from({ length: 5 }, (_, i) => ev({ sourceId: `a${i}`, dimension: 'flavor.heat', delta: FEEDBACK_POINTS }));
  const mixed = Array.from({ length: 5 }, (_, i) => ev({ sourceId: `b${i}`, dimension: 'flavor.heat', delta: i % 2 ? -FEEDBACK_POINTS : FEEDBACK_POINTS }));
  const up = computeProfile(DINER_A, agree).flavor.heat - p0.flavor.heat;
  const mix = computeProfile(DINER_A, mixed).flavor.heat - p0.flavor.heat;
  assert.ok(up > 0 && up > Math.abs(mix) * 2, `agree ${up} vs mixed ${mix}`);
  const down = computeProfile(DINER_A, agree.map((e) => ({ ...e, delta: -e.delta }))).flavor.heat - p0.flavor.heat;
  assert.ok(down < 0);
});

test('old meals count less than recent ones', () => {
  const now = new Date('2027-06-01T12:00:00Z');
  const recent = [ev({ sourceId: 'r', dimension: 'flavor.acidity', delta: FEEDBACK_POINTS, createdAt: new Date('2027-05-30T12:00:00Z') })];
  const old = [ev({ sourceId: 'o', dimension: 'flavor.acidity', delta: FEEDBACK_POINTS, createdAt: new Date('2025-05-30T12:00:00Z') })];
  const base = computeProfile(DINER_A, [], now).flavor.acidity;
  const r = computeProfile(DINER_A, recent, now).flavor.acidity - base;
  const o = computeProfile(DINER_A, old, now).flavor.acidity - base;
  assert.ok(r > o * 3, `recent ${r} vs two-year-old ${o}`);
});
