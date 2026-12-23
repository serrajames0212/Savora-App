/**
 * Account export and deletion. Export returns everything stored about the
 * signed-in person as JSON. Deletion requires the password and removes the
 * person's rows only; shared tables (places) are left intact.
 */
import { Router, Response } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import prisma from '../lib/prisma';
import { authMiddleware, AuthRequest } from '../middleware/auth';
import { planFor } from '../services/billing/plans';

const router = Router();
router.use(authMiddleware);

router.get('/me', async (req: AuthRequest, res: Response) => {
  const user = await prisma.user.findUnique({ where: { id: req.userId! } });
  if (!user) return void res.status(404).json({ error: 'Not found' });
  const { plan } = await planFor(user.id);
  res.json({ user: { id: user.id, email: user.email, name: user.name, onboardingComplete: user.onboardingComplete, createdAt: user.createdAt, plan } });
});

router.get('/export', async (req: AuthRequest, res: Response) => {
  const userId = req.userId!;
  const [user, answers, dietary, flavor, identity, evidence, snapshots, recipes, favorites, meals, list, subscription, sessions, reviews, posts, checkIns] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, name: true, createdAt: true, onboardingComplete: true } }),
    prisma.tasteAnswers.findUnique({ where: { userId } }),
    prisma.dietaryProfile.findUnique({ where: { userId } }),
    prisma.flavorGenome.findUnique({ where: { userId } }),
    prisma.culinaryIdentityGenome.findUnique({ where: { userId } }),
    prisma.tasteEvidence.findMany({ where: { userId } }),
    prisma.genomeSnapshot.findMany({ where: { userId } }),
    prisma.generatedRecipe.findMany({ where: { userId } }),
    prisma.favorite.findMany({ where: { userId } }),
    prisma.mealLog.findMany({ where: { userId } }),
    prisma.shoppingList.findUnique({ where: { userId }, include: { items: true } }),
    prisma.subscription.findUnique({ where: { userId }, select: { status: true, renewalDate: true } }),
    prisma.discoverySession.findMany({ where: { userId }, select: { id: true, city: true, createdAt: true, placeIds: true } }),
    prisma.restaurantReview.findMany({ where: { userId } }),
    prisma.communityPost.findMany({ where: { userId } }),
    prisma.checkIn.findMany({ where: { userId } }),
  ]);
  res.setHeader('Content-Disposition', 'attachment; filename="paliato-export.json"');
  res.json({ exportedAt: new Date().toISOString(), user, answers, dietary, flavor, identity, evidence, snapshots, recipes, favorites, meals, shoppingList: list, subscription, discoverySessions: sessions, reviews, posts, checkIns });
});

router.post('/delete', async (req: AuthRequest, res: Response) => {
  const userId = req.userId!;
  const body = z.object({ password: z.string().min(1), confirm: z.literal('DELETE') }).safeParse(req.body);
  if (!body.success) return void res.status(400).json({ error: 'Type DELETE and enter your password to confirm.' });
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || !(await bcrypt.compare(body.data.password, user.password))) return void res.status(401).json({ error: 'Password did not match.' });

  const list = await prisma.shoppingList.findUnique({ where: { userId } });
  const posts = await prisma.communityPost.findMany({ where: { userId }, select: { id: true } });
  const postIds = posts.map((p) => p.id);
  await prisma.$transaction([
    ...(list ? [prisma.shoppingItem.deleteMany({ where: { listId: list.id } }), prisma.shoppingList.delete({ where: { id: list.id } })] : []),
    prisma.communityReply.deleteMany({ where: { OR: [{ userId }, { postId: { in: postIds } }] } }),
    prisma.communityPost.deleteMany({ where: { userId } }),
    prisma.restaurantReview.deleteMany({ where: { userId } }),
    prisma.recipeHistory.deleteMany({ where: { userId } }),
    prisma.generatedRecipe.deleteMany({ where: { userId } }),
    prisma.favorite.deleteMany({ where: { userId } }),
    prisma.mealLog.deleteMany({ where: { userId } }),
    prisma.genomeSnapshot.deleteMany({ where: { userId } }),
    prisma.tasteEvidence.deleteMany({ where: { userId } }),
    prisma.tasteAnswers.deleteMany({ where: { userId } }),
    prisma.onboardingProgress.deleteMany({ where: { userId } }),
    prisma.flavorGenome.deleteMany({ where: { userId } }),
    prisma.culinaryIdentityGenome.deleteMany({ where: { userId } }),
    prisma.dietaryProfile.deleteMany({ where: { userId } }),
    prisma.subscription.deleteMany({ where: { userId } }),
    prisma.dailyUsage.deleteMany({ where: { userId } }),
    prisma.searchHistory.deleteMany({ where: { userId } }),
    prisma.discoverySession.deleteMany({ where: { userId } }),
    prisma.cookProgress.deleteMany({ where: { userId } }),
    prisma.checkIn.deleteMany({ where: { userId } }),
    prisma.requestKey.deleteMany({ where: { userId } }),
    prisma.analyticsEvent.deleteMany({ where: { userId } }),
    prisma.contentReport.deleteMany({ where: { reporterId: userId } }),
    prisma.userBlock.deleteMany({ where: { OR: [{ userId }, { blockedId: userId }] } }),
    prisma.user.delete({ where: { id: userId } }),
  ]);
  res.json({ deleted: true });
});

export default router;
