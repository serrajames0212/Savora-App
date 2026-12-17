/**
 * Allergies and strict dietary needs are hard boundaries; dislikes are avoided
 * where possible. Changing them also updates the stored onboarding answers so
 * the taste engine and every filter read the same values.
 */
import { Router, Response } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import prisma from '../lib/prisma';
import { authMiddleware, AuthRequest } from '../middleware/auth';
import { persistProfile } from '../services/taste/store';

const router = Router();
router.use(authMiddleware);

const schema = z.object({
  allergies: z.array(z.string().max(40)).max(30).default([]),
  restrictions: z.array(z.string().max(40)).max(20).default([]),
  dislikes: z.array(z.string().max(60)).max(40).default([]),
  noneConfirmed: z.boolean().default(false),
});

router.get('/profile', async (req: AuthRequest, res: Response) => {
  const profile = await prisma.dietaryProfile.findUnique({ where: { userId: req.userId! } });
  res.json({ profile: profile ?? { allergies: [], restrictions: [], dislikes: [], noneConfirmed: false } });
});

const save = async (req: AuthRequest, res: Response) => {
  const userId = req.userId!;
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return void res.status(400).json({ error: 'Invalid dietary profile' });
  const d = { ...parsed.data, dislikes: parsed.data.dislikes.map((x) => x.trim().toLowerCase()).filter(Boolean) };
  const noneConfirmed = d.allergies.length === 0 && d.restrictions.length === 0 && d.noneConfirmed;
  const profile = await prisma.dietaryProfile.upsert({
    where: { userId },
    create: { userId, allergies: d.allergies, restrictions: d.restrictions, dislikes: d.dislikes, noneConfirmed },
    update: { allergies: d.allergies, restrictions: d.restrictions, dislikes: d.dislikes, noneConfirmed },
  });
  const answers = await prisma.tasteAnswers.findUnique({ where: { userId } });
  if (answers) {
    const a = answers.answers as Record<string, unknown>;
    await prisma.tasteAnswers.update({
      where: { userId },
      data: { answers: { ...a, allergies: d.allergies, allergiesNone: d.allergies.length === 0 && noneConfirmed, dietary: d.restrictions, dietaryNone: d.restrictions.length === 0 && noneConfirmed, dislikes: d.dislikes } as Prisma.InputJsonValue },
    });
    await persistProfile(userId, 'dietary_changed');
  }
  res.json({ profile });
};
router.put('/profile', save);
router.post('/profile', save);

export default router;
