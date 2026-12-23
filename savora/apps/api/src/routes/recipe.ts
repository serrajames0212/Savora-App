/**
 * Cook: Tonight Feels Like, Generate Another, Fridge AI, Cook Mode progress.
 * Every recipe passes the same validator whether it comes from the model or
 * the Paliato kitchen library. Allowance is consumed only after success.
 */
import { Router, Response } from 'express';
import { z } from 'zod';
import prisma from '../lib/prisma';
import { authMiddleware, AuthRequest } from '../middleware/auth';
import { track } from '../lib/events';
import { generateRecipe, MOODS, serialiseRecipe, type GenerateRequest } from '../services/recipe/engine';
import { checkAllowance, consumeAllowance } from '../services/billing/plans';
import { loadProfile } from '../services/taste/store';
import { aiAvailable } from '../lib/ai';

import { ensureRecipeCheckIn } from './checkins';

const router = Router();
router.use(authMiddleware);

export const MOOD_INFO: Record<string, { label: string; line: string }> = {
  comfort: { label: 'Comfort', line: 'Warm, generous, familiar.' },
  bold: { label: 'Bold', line: 'Big flavours, char, spice and contrast.' },
  deep: { label: 'Deep', line: 'Slow, savoury, layered.' },
  ritual: { label: 'Ritual', line: 'A dish worth taking your time over.' },
  light: { label: 'Light', line: 'Bright, clean, fresh.' },
  surprise: { label: 'Surprise', line: 'Something you would not have picked.' },
};

/** Deterministic mood suggestion from the profile and the local hour. */
router.get('/moods', async (req: AuthRequest, res: Response) => {
  const p = await loadProfile(req.userId!);
  const hour = Number(req.query.hour ?? new Date().getHours());
  let suggested = 'comfort';
  if (p) {
    const f = p.flavor;
    if (f.mineralClean >= 70 || f.acidity >= 75) suggested = 'light';
    if (f.smokeChar >= 70 || f.heat >= 70 || f.aromaticSpice >= 75) suggested = 'bold';
    if (f.umami >= 75 && f.richness >= 65) suggested = 'deep';
    if (hour < 11) suggested = 'light';
  }
  res.json({ moods: MOODS.map((m) => ({ id: m, ...MOOD_INFO[m] })), suggested, aiAvailable: aiAvailable() });
});

const pantryItem = z.object({ name: z.string().min(1).max(60), quantity: z.number().min(0).max(100000).nullable().optional(), unit: z.string().max(12).nullable().optional() });

const generateSchema = z.object({
  mode: z.enum(['mood', 'fridge']).default('mood'),
  mood: z.enum(MOODS as unknown as [string, ...string[]]).nullable().optional(),
  craving: z.string().max(120).nullable().optional(),
  servings: z.number().int().min(1).max(12).default(2),
  maxMinutes: z.number().int().min(5).max(480).nullable().optional(),
  effort: z.enum(['low', 'medium', 'high']).nullable().optional(),
  cuisine: z.string().max(40).nullable().optional(),
  avoid: z.array(z.string().max(60)).max(20).default([]),
  pantry: z.array(pantryItem).max(60).optional(),
  pantryMode: z.enum(['only', 'extras']).optional(),
  staplesAssumed: z.boolean().default(true),
  requestKey: z.string().max(80).optional(),
});

async function runGenerate(req: AuthRequest, res: Response, overrides: Partial<GenerateRequest> = {}) {
  const userId = req.userId!;
  const parsed = generateSchema.safeParse({ ...req.body, ...overrides });
  if (!parsed.success) return void res.status(400).json({ error: 'Please check the request.' });
  const body = parsed.data;
  if (body.mode === 'fridge' && !body.pantry?.length) return void res.status(400).json({ error: 'Add at least one ingredient you have.' });

  // Idempotent retries: the same requestKey returns the same recipe and consumes nothing.
  if (body.requestKey) {
    const prior = await prisma.requestKey.findUnique({ where: { key: `recipe:${userId}:${body.requestKey}` } });
    if (prior?.result) {
      const id = (prior.result as { recipeId?: string }).recipeId;
      const r = id ? await prisma.generatedRecipe.findFirst({ where: { id, userId } }) : null;
      if (r) return void res.json({ recipe: serialiseRecipe(r), repeated: true });
    }
  }

  const allowance = await checkAllowance(userId, 'recipe');
  if (!allowance.allowed) {
    return void res.status(402).json({ error: `You have used today's ${allowance.limit} recipe generations on the free plan. Saved recipes stay available.`, code: 'limit_recipe', used: allowance.used, limit: allowance.limit });
  }
  const outcome = await generateRecipe(userId, {
    mode: body.mode,
    mood: (body.mood as GenerateRequest['mood']) ?? null,
    craving: body.craving ?? null,
    servings: body.servings,
    maxMinutes: body.maxMinutes ?? null,
    effort: body.effort ?? null,
    cuisine: body.cuisine ?? null,
    avoid: body.avoid,
    pantry: body.pantry?.map((x) => ({ name: x.name, quantity: x.quantity ?? null, unit: x.unit ?? null })),
    pantryMode: body.pantryMode ?? 'only',
    staplesAssumed: body.staplesAssumed,
  });
  if (!outcome.ok) {
    track(userId, 'generation_failed', { reason: outcome.reason, mode: body.mode });
    const status = outcome.reason === 'no_profile' ? 409 : 422;
    return void res.status(status).json({ error: outcome.message, code: outcome.reason, suggestions: outcome.suggestions });
  }
  await consumeAllowance(userId, 'recipe');
  if (body.requestKey) {
    await prisma.requestKey.create({ data: { key: `recipe:${userId}:${body.requestKey}`, userId, result: { recipeId: outcome.recipeId } } }).catch(() => {});
  }
  const r = await prisma.generatedRecipe.findUniqueOrThrow({ where: { id: outcome.recipeId } });
  const after = await checkAllowance(userId, 'recipe');
  res.json({ recipe: serialiseRecipe(r), source: outcome.source, note: outcome.note, allowance: { used: after.used, limit: after.limit } });
}

router.post('/generate', (req: AuthRequest, res: Response) => runGenerate(req, res, { mode: 'mood' }));
router.post('/fridge', (req: AuthRequest, res: Response) => runGenerate(req, res, { mode: 'fridge' }));
router.post('/fridge/generate', (req: AuthRequest, res: Response) => runGenerate(req, res, { mode: 'fridge' })); // legacy path

/** Generate Another: same inputs as the original, new recipe (novelty is enforced by the engine). */
router.post('/:id/another', async (req: AuthRequest, res: Response) => {
  const prev = await prisma.generatedRecipe.findFirst({ where: { id: req.params.id, userId: req.userId! } });
  if (!prev) return void res.status(404).json({ error: 'Not found' });
  const fp = (prev.flavorProfile ?? {}) as { pantry?: unknown };
  req.body = { ...(req.body ?? {}), mood: req.body?.mood ?? ((MOODS as readonly string[]).includes(prev.mood) ? prev.mood : null), servings: req.body?.servings ?? prev.servings };
  if (prev.source === 'fridge' && !req.body.pantry) {
    return void res.status(400).json({ error: 'Send the same ingredient list again to get another fridge recipe.', pantryNeeded: true, hadPantry: !!fp.pantry });
  }
  return runGenerate(req, res, { mode: prev.source === 'fridge' ? 'fridge' : 'mood' });
});

// History must be declared before /:id
router.get('/history', async (req: AuthRequest, res: Response) => {
  const limit = Math.min(50, Number(req.query.limit ?? 20) || 20);
  const rows = await prisma.generatedRecipe.findMany({ where: { userId: req.userId! }, orderBy: { createdAt: 'desc' }, take: limit });
  res.json({ recipes: rows.map(serialiseRecipe) });
});

router.get('/:id', async (req: AuthRequest, res: Response) => {
  const userId = req.userId!;
  const r = await prisma.generatedRecipe.findFirst({ where: { id: req.params.id, userId } });
  if (!r) return void res.status(404).json({ error: 'Not found' });
  const [fav, progress] = await Promise.all([
    prisma.favorite.findFirst({ where: { userId, itemType: 'recipe', itemId: r.id } }),
    prisma.cookProgress.findUnique({ where: { userId_recipeId: { userId, recipeId: r.id } } }),
  ]);
  res.json({ recipe: { ...serialiseRecipe(r), saved: !!fav }, progress: progress ? { step: progress.step, servings: progress.servings } : null });
});

router.put('/:id/progress', async (req: AuthRequest, res: Response) => {
  const userId = req.userId!;
  const body = z.object({ step: z.number().int().min(0).max(200), servings: z.number().int().min(1).max(24).nullable().optional() }).safeParse(req.body);
  if (!body.success) return void res.status(400).json({ error: 'Invalid progress' });
  const r = await prisma.generatedRecipe.findFirst({ where: { id: req.params.id, userId }, select: { id: true } });
  if (!r) return void res.status(404).json({ error: 'Not found' });
  const existing = await prisma.cookProgress.findUnique({ where: { userId_recipeId: { userId, recipeId: r.id } } });
  await prisma.cookProgress.upsert({
    where: { userId_recipeId: { userId, recipeId: r.id } },
    create: { userId, recipeId: r.id, step: body.data.step, servings: body.data.servings ?? null },
    update: { step: body.data.step, servings: body.data.servings ?? undefined },
  });
  track(userId, existing ? 'cook_step_completed' : 'cooking_started', { step: body.data.step });
  if (!existing) await ensureRecipeCheckIn(userId, r.id);
  res.json({ ok: true });
});

export default router;

