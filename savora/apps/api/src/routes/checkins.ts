/**
 * "How was it?" check-ins. A place marked "Going here", or a recipe started in
 * Cook Mode, gets one gentle question the next time the app is opened after it
 * is due. Answering means logging the meal; Skip closes it. Never repeated.
 */
import { Router, Response } from 'express';
import { z } from 'zod';
import prisma from '../lib/prisma';
import { authMiddleware, AuthRequest } from '../middleware/auth';
import { track } from '../lib/events';

const router = Router();
router.use(authMiddleware);

const HOURS = 3_600_000;
/** Ask about a recipe this long after Cook Mode was started, unless they log it first. */
export const RECIPE_CHECKIN_DELAY_H = 12;

export async function ensureRecipeCheckIn(userId: string, recipeId: string): Promise<void> {
  const open = await prisma.checkIn.findFirst({ where: { userId, recipeId, status: 'open' } });
  if (open) return;
  const logged = await prisma.mealLog.findFirst({ where: { userId, recipeId } });
  if (logged) return;
  const r = await prisma.generatedRecipe.findFirst({ where: { id: recipeId, userId }, select: { title: true } });
  await prisma.checkIn.create({ data: { userId, kind: 'recipe', recipeId, recipeTitle: r?.title ?? null, dueAt: new Date(Date.now() + RECIPE_CHECKIN_DELAY_H * HOURS) } });
}

const view = (c: Awaited<ReturnType<typeof prisma.checkIn.findFirst>>) =>
  c && { id: c.id, kind: c.kind, placeId: c.placeId, placeName: c.placeName, cuisine: c.cuisine, recipeId: c.recipeId, recipeTitle: c.recipeTitle, dueAt: c.dueAt, status: c.status };

/** "Going here": ask how it went 2 hours after the planned time, or the next day. */
router.post('/going', async (req: AuthRequest, res: Response) => {
  const userId = req.userId!;
  const b = z.object({ placeId: z.string().max(40), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(), time: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional() }).safeParse(req.body);
  if (!b.success) return void res.status(400).json({ error: 'Invalid request' });
  const place = await prisma.place.findUnique({ where: { id: b.data.placeId } });
  if (!place) return void res.status(404).json({ error: 'Place not found' });
  let due = new Date(Date.now() + 12 * HOURS);
  if (b.data.date && b.data.time) {
    const planned = new Date(`${b.data.date}T${b.data.time}:00`);
    if (!Number.isNaN(+planned)) due = new Date(Math.max(+planned + 2 * HOURS, Date.now() + 1 * HOURS));
  }
  const existing = await prisma.checkIn.findFirst({ where: { userId, placeId: place.id, status: 'open' } });
  const c = existing
    ? await prisma.checkIn.update({ where: { id: existing.id }, data: { dueAt: due } })
    : await prisma.checkIn.create({ data: { userId, kind: 'place', placeId: place.id, placeName: place.name, cuisine: place.cuisine, dueAt: due } });
  track(userId, 'going_here');
  res.status(existing ? 200 : 201).json({ checkIn: view(c) });
});

/** Changed plans: no question will be asked. */
router.delete('/going/:placeId', async (req: AuthRequest, res: Response) => {
  await prisma.checkIn.updateMany({ where: { userId: req.userId!, placeId: req.params.placeId, status: 'open' }, data: { status: 'skipped' } });
  res.json({ ok: true });
});

router.get('/going/:placeId', async (req: AuthRequest, res: Response) => {
  const c = await prisma.checkIn.findFirst({ where: { userId: req.userId!, placeId: req.params.placeId, status: 'open' } });
  res.json({ going: !!c, checkIn: view(c) });
});

/** At most one due question at a time, oldest first. */
router.get('/due', async (req: AuthRequest, res: Response) => {
  const c = await prisma.checkIn.findFirst({ where: { userId: req.userId!, status: 'open', dueAt: { lte: new Date() } }, orderBy: { dueAt: 'asc' } });
  res.json({ checkIn: view(c) });
});

router.post('/:id/skip', async (req: AuthRequest, res: Response) => {
  const r = await prisma.checkIn.updateMany({ where: { id: req.params.id, userId: req.userId!, status: 'open' }, data: { status: 'skipped' } });
  if (r.count) track(req.userId!, 'checkin_skipped');
  res.json({ ok: true });
});

export default router;
