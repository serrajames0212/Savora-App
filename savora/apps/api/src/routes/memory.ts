/**
 * Memory Vault: the meals you logged, the places and recipes you saved, in
 * order. Free plan shows the last N days (configured in plans.ts); nothing is
 * generated or summarised by a model.
 */
import { Router, Response } from 'express';
import prisma from '../lib/prisma';
import { authMiddleware, AuthRequest } from '../middleware/auth';
import { planFor } from '../services/billing/plans';

const router = Router();
router.use(authMiddleware);

router.get('/', async (req: AuthRequest, res: Response) => {
  const userId = req.userId!;
  const { plan, limits } = await planFor(userId);
  const from = limits.memoryVaultDays === null ? new Date(0) : new Date(Date.now() - limits.memoryVaultDays * 86400000);
  const [logs, olderCount, recipes] = await Promise.all([
    prisma.mealLog.findMany({ where: { userId, loggedAt: { gte: from } }, orderBy: { loggedAt: 'desc' }, take: 200 }),
    prisma.mealLog.count({ where: { userId, loggedAt: { lt: from } } }),
    prisma.generatedRecipe.findMany({ where: { userId, createdAt: { gte: from } }, orderBy: { createdAt: 'desc' }, take: 100, select: { id: true, title: true, mood: true, cuisineInspiration: true, createdAt: true } }),
  ]);
  const cuisines: Record<string, number> = {};
  for (const l of logs) if (l.cuisine) cuisines[l.cuisine] = (cuisines[l.cuisine] ?? 0) + 1;
  res.json({
    plan,
    windowDays: limits.memoryVaultDays,
    hiddenOlder: olderCount,
    entries: logs.map((l) => ({ id: l.id, kind: l.kind, name: l.recipeName, placeName: l.placeName, placeId: l.placeId, recipeId: l.recipeId, reaction: l.reaction, memory: l.memory, company: l.company, feedbackText: l.feedbackText, loggedAt: l.loggedAt })),
    recipes,
    patterns: { cuisines: Object.entries(cuisines).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([c, n]) => ({ cuisine: c, count: n })), total: logs.length },
  });
});

export default router;
