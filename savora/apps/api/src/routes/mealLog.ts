/**
 * Log a meal → one skippable follow-up → visible learning, with undo.
 * Learning is stored as evidence rows tied to the log, so editing or deleting
 * a log revokes exactly what it taught.
 */
import { Router, Response } from 'express';
import { z } from 'zod';
import prisma from '../lib/prisma';
import { authMiddleware, AuthRequest } from '../middleware/auth';
import { track } from '../lib/events';
import { addEvidence, loadProfile, persistProfile, profileView, revokeEvidenceForSource } from '../services/taste/store';
import { EXPERIENCE_TAGS, FOOD_TAGS, describeEvidence, diffProfiles, feedbackEvidence, mealWeight, reactionEvidence, tagEvidence, type Reaction } from '../services/taste/learning';
import { followUpQuestion } from '../services/taste/feedback';
import type { FlavorDim } from '../services/taste/dimensions';

const router = Router();
router.use(authMiddleware);

const createSchema = z.object({
  kind: z.enum(['cooked', 'ordered', 'outside']).default('cooked'),
  recipeId: z.string().max(40).nullable().optional(),
  placeId: z.string().max(40).nullable().optional(),
  name: z.string().min(1).max(120),
  reaction: z.enum(['loved', 'liked', 'ok', 'disliked']).nullable().optional(),
  wouldHaveAgain: z.boolean().nullable().optional(),
  company: z.string().max(60).nullable().optional(),
  memory: z.string().max(500).nullable().optional(),
  moodTag: z.string().max(30).nullable().optional(),
  dish: z.string().max(120).nullable().optional(),
  tags: z.array(z.string().max(30)).max(12).default([]),
  chosenByMe: z.boolean().default(true),
  occasion: z.string().max(30).nullable().optional(),
  checkInId: z.string().max(40).nullable().optional(),
  idempotencyKey: z.string().max(80).optional(),
});
const KNOWN_TAGS = new Set<string>([...Object.keys(FOOD_TAGS), ...EXPERIENCE_TAGS]);

async function dishContext(userId: string, recipeId?: string | null, placeId?: string | null) {
  let vector: Partial<Record<FlavorDim, number>> | null = null;
  let cuisine: string | null = null;
  let placeName: string | null = null;
  if (recipeId) {
    const r = await prisma.generatedRecipe.findFirst({ where: { id: recipeId, userId } });
    if (!r) return null;
    const fp = (r.flavorProfile ?? {}) as { vector?: Record<string, number>; cuisine?: string };
    if (fp.vector) vector = Object.fromEntries(Object.entries(fp.vector).map(([k, v]) => [k, v <= 1 ? v * 100 : v])) as Partial<Record<FlavorDim, number>>;
    cuisine = fp.cuisine ?? null;
  }
  if (placeId) {
    const p = await prisma.place.findUnique({ where: { id: placeId } });
    if (!p) return null;
    cuisine = cuisine ?? p.cuisine;
    placeName = p.name;
  }
  return { vector, cuisine, placeName };
}

function serialise(l: Awaited<ReturnType<typeof prisma.mealLog.findFirst>>) {
  if (!l) return null;
  return {
    id: l.id, kind: l.kind, name: l.recipeName, recipeId: l.recipeId, placeId: l.placeId, placeName: l.placeName, cuisine: l.cuisine,
    reaction: l.reaction, wouldHaveAgain: l.wouldHaveAgain, feedbackText: l.feedbackText, company: l.company, memory: l.memory,
    dish: l.dish, tags: l.tags, chosenByMe: l.chosenByMe, occasion: l.occasion,
    loggedAt: l.loggedAt,
  };
}

router.post('/', async (req: AuthRequest, res: Response) => {
  const userId = req.userId!;
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return void res.status(400).json({ error: 'Please name the meal.' });
  const b = parsed.data;

  if (b.idempotencyKey) {
    const existing = await prisma.mealLog.findUnique({ where: { idempotencyKey: `${userId}:${b.idempotencyKey}` } });
    if (existing && existing.userId === userId) return void res.json({ log: serialise(existing), followUp: existing.feedbackText ? null : followUpQuestion(existing.reaction), changes: [], repeated: true });
  }
  const ctx = await dishContext(userId, b.recipeId, b.placeId);
  if (!ctx) return void res.status(404).json({ error: 'That recipe or place was not found.' });

  const before = await loadProfile(userId);
  const log = await prisma.mealLog.create({
    data: {
      userId, kind: b.kind, recipeId: b.recipeId ?? null, placeId: b.placeId ?? null, placeName: ctx.placeName, recipeName: b.name,
      cuisine: ctx.cuisine, reaction: b.reaction ?? null, wouldHaveAgain: b.wouldHaveAgain ?? null, company: b.company ?? null,
      memory: b.memory ?? null, moodTag: b.moodTag ?? null, idempotencyKey: b.idempotencyKey ? `${userId}:${b.idempotencyKey}` : null,
      dish: b.dish?.trim() || null, tags: b.tags.filter((t) => KNOWN_TAGS.has(t)), chosenByMe: b.chosenByMe, occasion: b.occasion ?? null,
    },
  });
  if (b.checkInId) {
    const closed = await prisma.checkIn.updateMany({ where: { id: b.checkInId, userId, status: 'open' }, data: { status: 'answered', mealLogId: log.id } });
    if (closed.count) track(userId, 'checkin_answered');
  } else {
    // Logging a meal for a place or recipe answers any open "How was it?" for it.
    await prisma.checkIn.updateMany({ where: { userId, status: 'open', OR: [b.placeId ? { placeId: b.placeId } : { id: '-' }, b.recipeId ? { recipeId: b.recipeId } : { id: '-' }] }, data: { status: 'answered', mealLogId: log.id } });
  }
  let changes: ReturnType<typeof diffProfiles> = [];
  const mult = mealWeight({ reaction: b.reaction, wouldHaveAgain: b.wouldHaveAgain, chosenByMe: b.chosenByMe });
  if (before) {
    const rows = [
      ...(b.reaction ? reactionEvidence({ logId: log.id, reaction: b.reaction as Reaction, dishVector: ctx.vector, cuisine: ctx.cuisine, multiplier: mult }) : []),
      ...tagEvidence(log.id, b.tags, b.chosenByMe ? 1 : 0.5),
    ];
    const ids = await addEvidence(userId, rows);
    if (ids.length) {
      const after = await persistProfile(userId, 'meal_reaction', ids);
      if (after) changes = diffProfiles(before, after, 'meal_log', log.id);
    }
  }
  track(userId, 'meal_logged', { kind: b.kind, reaction: b.reaction ?? null });
  res.status(201).json({ log: serialise(log), followUp: followUpQuestion(b.reaction), changes });
});

/** The one skippable follow-up. */
router.post('/:id/feedback', async (req: AuthRequest, res: Response) => {
  const userId = req.userId!;
  const body = z.object({ text: z.string().max(500).optional(), skip: z.boolean().optional() }).safeParse(req.body);
  if (!body.success) return void res.status(400).json({ error: 'Invalid feedback' });
  const log = await prisma.mealLog.findFirst({ where: { id: req.params.id, userId } });
  if (!log) return void res.status(404).json({ error: 'Not found' });
  if (body.data.skip || !body.data.text?.trim()) return void res.json({ skipped: true, changes: [], understood: [] });

  const before = await loadProfile(userId);
  // Re-answering replaces the earlier answer's evidence rather than stacking it.
  const fbOnly = { userId, source: 'meal_log', sourceId: log.id, kind: { in: ['feedback', 'context'] }, idempotencyKey: { startsWith: 'fb:' } };
  await prisma.tasteEvidence.updateMany({ where: { ...fbOnly, revokedAt: null }, data: { revokedAt: new Date() } });
  await prisma.tasteEvidence.deleteMany({ where: { ...fbOnly, revokedAt: { not: null } } });
  const { rows, understood } = feedbackEvidence(log.id, body.data.text, log.chosenByMe ? 1 : 0.5);
  await prisma.mealLog.update({ where: { id: log.id }, data: { feedbackText: body.data.text.trim() } });
  const ids = await addEvidence(userId, rows);
  const after = await persistProfile(userId, 'meal_feedback', ids);
  const changes = before && after ? diffProfiles(before, after, 'meal_log', log.id) : [];
  track(userId, 'feedback_given', { signals: understood.length });
  const evidence = await prisma.tasteEvidence.findMany({ where: { id: { in: ids } } });
  res.json({
    understood,
    changes,
    evidence: evidence.map(describeEvidence),
    nothingLearned: rows.length === 0 ? 'Thanks. We kept your note, but it did not change your taste profile.' : null,
    profile: after ? await profileView(userId, after) : null,
  });
});

router.get('/', async (req: AuthRequest, res: Response) => {
  const rows = await prisma.mealLog.findMany({ where: { userId: req.userId! }, orderBy: { loggedAt: 'desc' }, take: Math.min(100, Number(req.query.limit ?? 30) || 30) });
  res.json({ logs: rows.map(serialise) });
});

router.get('/:id', async (req: AuthRequest, res: Response) => {
  const userId = req.userId!;
  const log = await prisma.mealLog.findFirst({ where: { id: req.params.id, userId } });
  if (!log) return void res.status(404).json({ error: 'Not found' });
  const evidence = await prisma.tasteEvidence.findMany({ where: { userId, source: 'meal_log', sourceId: log.id }, orderBy: { createdAt: 'asc' } });
  res.json({ log: serialise(log), learned: evidence.map((e) => ({ ...describeEvidence(e), revoked: !!e.revokedAt })) });
});

router.patch('/:id', async (req: AuthRequest, res: Response) => {
  const userId = req.userId!;
  const body = z.object({ reaction: z.enum(['loved', 'liked', 'ok', 'disliked']).nullable().optional(), memory: z.string().max(500).nullable().optional(), company: z.string().max(60).nullable().optional(), wouldHaveAgain: z.boolean().nullable().optional() }).safeParse(req.body);
  if (!body.success) return void res.status(400).json({ error: 'Invalid update' });
  const log = await prisma.mealLog.findFirst({ where: { id: req.params.id, userId } });
  if (!log) return void res.status(404).json({ error: 'Not found' });
  const before = await loadProfile(userId);
  const updated = await prisma.mealLog.update({ where: { id: log.id }, data: body.data });
  let changes: ReturnType<typeof diffProfiles> = [];
  if (body.data.reaction !== undefined && body.data.reaction !== log.reaction) {
    await prisma.tasteEvidence.deleteMany({ where: { userId, source: 'meal_log', sourceId: log.id, kind: 'reaction' } });
    const ctx = await dishContext(userId, log.recipeId, log.placeId);
    const mult = mealWeight({ reaction: body.data.reaction, wouldHaveAgain: body.data.wouldHaveAgain ?? log.wouldHaveAgain, chosenByMe: log.chosenByMe });
    const ids = body.data.reaction ? await addEvidence(userId, reactionEvidence({ logId: log.id, reaction: body.data.reaction as Reaction, dishVector: ctx?.vector, cuisine: log.cuisine, multiplier: mult })) : [];
    const after = await persistProfile(userId, 'meal_edit', ids);
    if (before && after) changes = diffProfiles(before, after, 'meal_log', log.id);
  }
  res.json({ log: serialise(updated), changes });
});

router.delete('/:id', async (req: AuthRequest, res: Response) => {
  const userId = req.userId!;
  const log = await prisma.mealLog.findFirst({ where: { id: req.params.id, userId } });
  if (!log) return void res.status(404).json({ error: 'Not found' });
  const before = await loadProfile(userId);
  const revoked = await revokeEvidenceForSource(userId, 'meal_log', log.id);
  await prisma.mealLog.delete({ where: { id: log.id } });
  const after = revoked ? await persistProfile(userId, 'meal_deleted') : null;
  res.json({ ok: true, revoked, changes: before && after ? diffProfiles(before, after, 'meal_delete', log.id) : [] });
});

export default router;
