/**
 * Onboarding, Taste Genome view, corrections and "what Paliato learned".
 * Numbers come only from the deterministic taste engine.
 */
import { Router, Response } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { EMPTY_ANSWERS, ONBOARDING_VERSION, onboardingIsSufficient, type OnboardingAnswers } from '@paliato/shared-types';
import prisma from '../lib/prisma';
import { authMiddleware, AuthRequest } from '../middleware/auth';
import { track } from '../lib/events';
import { addEvidence, loadEvidence, loadProfile, persistProfile, profileView } from '../services/taste/store';
import { describeEvidence, diffProfiles } from '../services/taste/learning';
import { BEHAVIOUR_AXES, FLAVOR_DIMS, FLAVOR_LABEL, TEXTURES, normaliseCuisine } from '../services/taste/dimensions';
import { identityBySlug } from '../services/taste/identity';
import { EVIDENCE_WEIGHT } from '../services/taste/profile';

const router = Router();
router.use(authMiddleware);

const answersSchema = z
  .object({
    version: z.number().optional(),
    allergies: z.array(z.string().max(40)).max(30).default([]),
    allergiesNone: z.boolean().default(false),
    dietary: z.array(z.string().max(40)).max(20).default([]),
    dietaryNone: z.boolean().default(false),
    dislikes: z.array(z.string().max(60)).max(40).default([]),
    cuisinesLoved: z.array(z.string().max(40)).max(30).default([]),
    cuisinesCurious: z.array(z.string().max(40)).max(30).default([]),
    foods: z.record(z.enum(['love', 'like', 'meh', 'dislike', 'untried'])).default({}),
    contrasts: z.record(z.enum(['a', 'b', 'both', 'depends', 'untried'])).default({}),
    cooking: z.object({ confidence: z.enum(['beginner', 'comfortable', 'confident', 'expert']).nullable().optional(), weeknightMinutes: z.number().min(5).max(240).nullable().optional() }).passthrough().default({}),
    style: z.record(z.unknown()).default({}),
    fineTune: z.record(z.number().min(0).max(100)).optional(),
  })
  .passthrough();

function cleanAnswers(raw: unknown): OnboardingAnswers {
  const a = answersSchema.parse(raw) as unknown as OnboardingAnswers;
  return { ...EMPTY_ANSWERS, ...a, version: ONBOARDING_VERSION };
}

// ─── onboarding progress (server-side resume) ──────────────────────────────

router.get('/onboarding', async (req: AuthRequest, res: Response) => {
  const userId = req.userId!;
  const [progress, user] = await Promise.all([
    prisma.onboardingProgress.findUnique({ where: { userId } }),
    prisma.user.findUnique({ where: { id: userId }, select: { onboardingComplete: true } }),
  ]);
  res.json({ complete: user?.onboardingComplete ?? false, step: progress?.step ?? 0, answers: progress?.answers ?? null, version: ONBOARDING_VERSION, redo: await redoStatus(userId) });
});

export const REDO_WINDOW_DAYS = 7;
async function redoStatus(userId: string): Promise<{ available: boolean; until: string | null; used: boolean }> {
  const row = await prisma.tasteAnswers.findUnique({ where: { userId }, select: { firstCompletedAt: true, completedAt: true, redoUsedAt: true } });
  const first = row?.firstCompletedAt ?? row?.completedAt ?? null;
  if (!first) return { available: false, until: null, used: false };
  const until = new Date(+first + REDO_WINDOW_DAYS * 86_400_000);
  return { available: !row?.redoUsedAt && until > new Date(), until: until.toISOString(), used: !!row?.redoUsedAt };
}

router.get('/redo', async (req: AuthRequest, res: Response) => {
  res.json(await redoStatus(req.userId!));
});

/** The one Taste Genome redo: allowed once, within 7 days of the first. Logged meals are kept. */
router.post('/redo', async (req: AuthRequest, res: Response) => {
  const userId = req.userId!;
  const st = await redoStatus(userId);
  if (!st.available) {
    return void res.status(409).json({ error: st.used ? 'You have already redone your Taste Genome. It now evolves from the meals you log.' : 'The redo is only available in your first 7 days.', code: 'redo_unavailable' });
  }
  const row = await prisma.tasteAnswers.findUnique({ where: { userId } });
  await prisma.$transaction([
    prisma.tasteAnswers.update({ where: { userId }, data: { redoUsedAt: new Date() } }),
    prisma.user.update({ where: { id: userId }, data: { onboardingComplete: false } }),
    prisma.onboardingProgress.upsert({
      where: { userId },
      // Keep allergies and diet; taste answers start fresh.
      create: { userId, step: 0, answers: { ...EMPTY_ANSWERS, ...pickSafety(row?.answers) } as unknown as Prisma.InputJsonValue },
      update: { step: 0, answers: { ...EMPTY_ANSWERS, ...pickSafety(row?.answers) } as unknown as Prisma.InputJsonValue },
    }),
  ]);
  track(userId, 'genome_redo_started');
  res.json({ ok: true });
});

function pickSafety(a: unknown): Partial<OnboardingAnswers> {
  const x = (a ?? {}) as Partial<OnboardingAnswers>;
  return { allergies: x.allergies ?? [], allergiesNone: x.allergiesNone ?? false, dietary: x.dietary ?? [], dietaryNone: x.dietaryNone ?? false, dislikes: x.dislikes ?? [] };
}

router.put('/onboarding', async (req: AuthRequest, res: Response) => {
  const userId = req.userId!;
  const body = z.object({ step: z.number().int().min(0).max(50), answers: z.unknown() }).safeParse(req.body);
  if (!body.success) return void res.status(400).json({ error: 'Invalid progress' });
  const answers = cleanAnswers(body.data.answers ?? {});
  const existing = await prisma.onboardingProgress.findUnique({ where: { userId } });
  await prisma.onboardingProgress.upsert({
    where: { userId },
    create: { userId, step: body.data.step, answers: answers as unknown as Prisma.InputJsonValue },
    update: { step: body.data.step, answers: answers as unknown as Prisma.InputJsonValue },
  });
  if (!existing) track(userId, 'onboarding_started');
  res.json({ ok: true });
});

router.post('/onboarding/complete', async (req: AuthRequest, res: Response) => {
  const userId = req.userId!;
  let answers: OnboardingAnswers;
  try {
    answers = cleanAnswers(req.body?.answers ?? req.body);
  } catch {
    return void res.status(400).json({ error: 'Some answers could not be read. Please check the last step.' });
  }
  const sufficiency = onboardingIsSufficient(answers);
  if (!sufficiency.ok) return void res.status(422).json({ error: 'A few answers are still needed.', missing: sufficiency.missing });

  // Once established, the Taste Genome only evolves from meals. The one
  // exception is a single redo within 7 days (started via POST /taste/redo).
  const [prior, userRow] = await Promise.all([
    prisma.tasteAnswers.findUnique({ where: { userId } }),
    prisma.user.findUnique({ where: { id: userId }, select: { onboardingComplete: true } }),
  ]);
  if (prior?.completedAt && userRow?.onboardingComplete) {
    return void res.status(409).json({ error: 'Your Taste Genome is set. It now evolves from the meals you log.', code: 'genome_locked' });
  }

  answers.dislikes = answers.dislikes.map((d) => d.trim().toLowerCase()).filter(Boolean);
  answers.cuisinesLoved = answers.cuisinesLoved.map((c) => normaliseCuisine(c) ?? c);
  answers.cuisinesCurious = answers.cuisinesCurious.map((c) => normaliseCuisine(c) ?? c);

  // Answers and dietary profile are stored first; onboarding is only marked
  // complete after the computed profile has been written successfully.
  await prisma.$transaction([
    prisma.tasteAnswers.upsert({
      where: { userId },
      create: { userId, version: ONBOARDING_VERSION, answers: answers as unknown as Prisma.InputJsonValue, completedAt: new Date(), firstCompletedAt: new Date() },
      update: { version: ONBOARDING_VERSION, answers: answers as unknown as Prisma.InputJsonValue, completedAt: new Date(), firstCompletedAt: prior?.firstCompletedAt ?? prior?.completedAt ?? new Date() },
    }),
    prisma.dietaryProfile.upsert({
      where: { userId },
      create: { userId, allergies: answers.allergies, restrictions: answers.dietary, dislikes: answers.dislikes, noneConfirmed: answers.allergiesNone && answers.dietaryNone },
      update: { allergies: answers.allergies, restrictions: answers.dietary, dislikes: answers.dislikes, noneConfirmed: answers.allergiesNone && answers.dietaryNone },
    }),
  ]);
  const profile = await persistProfile(userId, 'onboarding');
  if (!profile) return void res.status(500).json({ error: 'Your profile could not be built. Your answers are saved; please try again.' });
  await prisma.user.update({ where: { id: userId }, data: { onboardingComplete: true } });
  await prisma.onboardingProgress.deleteMany({ where: { userId } });
  track(userId, 'onboarding_completed', { foods: Object.keys(answers.foods).length });
  res.json({ profile: await profileView(userId, profile) });
});

// ─── profile ───────────────────────────────────────────────────────────────

router.get('/profile', async (req: AuthRequest, res: Response) => {
  const userId = req.userId!;
  const p = await loadProfile(userId);
  if (!p) return void res.status(404).json({ error: 'No taste profile yet', needsOnboarding: true });
  res.json({ profile: await profileView(userId, p) });
});

router.get('/answers', async (req: AuthRequest, res: Response) => {
  const row = await prisma.tasteAnswers.findUnique({ where: { userId: req.userId! } });
  res.json({ answers: row?.answers ?? null });
});

/**
 * Manual edits to the Taste Genome are no longer offered: it evolves only from
 * meals people log. Allergies and diet stay editable under /dietary.
 */
router.post('/correct', (_req: AuthRequest, res: Response) => {
  res.status(410).json({ error: 'Your Taste Genome now evolves from the meals you log, so it cannot be edited directly.', code: 'genome_locked' });
});

router.post('/confirm', async (req: AuthRequest, res: Response) => {
  track(req.userId!, 'feedback_given', { kind: 'profile_confirmed' });
  res.json({ ok: true });
});

// ─── learning ledger ───────────────────────────────────────────────────────

router.get('/learned', async (req: AuthRequest, res: Response) => {
  const userId = req.userId!;
  const rows = await prisma.tasteEvidence.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 60 });
  res.json({
    items: rows.map((r) => ({ ...describeEvidence(r), revoked: !!r.revokedAt, kind: r.kind })),
  });
});

/** Undo a single learned change. Recomputing from the remaining evidence restores the previous state. */
router.post('/evidence/:id/revoke', async (req: AuthRequest, res: Response) => {
  const userId = req.userId!;
  const row = await prisma.tasteEvidence.findFirst({ where: { id: req.params.id, userId } });
  if (!row) return void res.status(404).json({ error: 'Not found' });
  const before = await loadProfile(userId);
  await prisma.tasteEvidence.update({ where: { id: row.id }, data: { revokedAt: new Date() } });
  const after = await persistProfile(userId, 'revoked', [row.id]);
  res.json({ profile: await profileView(userId, after!), changes: diffProfiles(before, after!, 'revoke', row.id) });
});

router.post('/evidence/:id/restore', async (req: AuthRequest, res: Response) => {
  const userId = req.userId!;
  const row = await prisma.tasteEvidence.findFirst({ where: { id: req.params.id, userId } });
  if (!row) return void res.status(404).json({ error: 'Not found' });
  await prisma.tasteEvidence.update({ where: { id: row.id }, data: { revokedAt: null } });
  const after = await persistProfile(userId, 'restored', [row.id]);
  res.json({ profile: await profileView(userId, after!) });
});

/** Taste Evolution: stored snapshots only — nothing is invented. */
router.get('/evolution', async (req: AuthRequest, res: Response) => {
  const userId = req.userId!;
  const snaps = await prisma.genomeSnapshot.findMany({ where: { userId, type: 'taste' }, orderBy: { createdAt: 'asc' }, take: 200 });
  const evidenceCount = (await loadEvidence(userId)).length;
  res.json({
    snapshots: snaps.map((s, i) => {
      const data = s.data as { flavor?: Record<string, number>; identity?: string };
      const prev = i > 0 ? (snaps[i - 1].data as { flavor?: Record<string, number>; identity?: string }) : null;
      // What moved since the previous stored state (display scale 0–10, ≥0.3 points).
      const changes = prev?.flavor && data.flavor
        ? Object.keys(data.flavor)
            .map((dim) => ({ dim, label: FLAVOR_LABEL[dim as keyof typeof FLAVOR_LABEL] ?? dim, move: (data.flavor![dim] ?? 0) - (prev.flavor![dim] ?? 0) }))
            .filter((c) => Math.abs(c.move) >= 1)
            .sort((a, b) => Math.abs(b.move) - Math.abs(a.move))
            .slice(0, 4)
            // Words only: the scale behind it stays private.
            .map((c) => ({ dim: c.dim, text: `${c.move > 0 ? 'More' : 'Less'} drawn to ${c.label.toLowerCase()}` }))
        : [];
      return { id: s.id, createdAt: s.createdAt, ...data, identityName: identityBySlug(data.identity)?.title ?? null, identityChanged: !!prev && prev.identity !== data.identity, changes };
    }),
    evidenceCount,
    enoughHistory: snaps.length >= 2,
  });
});

export default router;
