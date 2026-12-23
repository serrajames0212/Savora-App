/**
 * Saved: recipes and places by stable id. Reopening a saved item never
 * regenerates it and never consumes an allowance.
 */
import { Router, Response } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import prisma from '../lib/prisma';
import { authMiddleware, AuthRequest } from '../middleware/auth';
import { track } from '../lib/events';
import { planFor } from '../services/billing/plans';
import { serialiseRecipe } from '../services/recipe/engine';

const router = Router();
router.use(authMiddleware);

router.get('/', async (req: AuthRequest, res: Response) => {
  const userId = req.userId!;
  const type = typeof req.query.type === 'string' && req.query.type !== 'all' ? req.query.type : undefined;
  const favs = await prisma.favorite.findMany({ where: { userId, ...(type ? { itemType: type } : {}) }, orderBy: { savedAt: 'desc' } });
  const recipeIds = favs.filter((f) => f.itemType === 'recipe').map((f) => f.itemId);
  const placeIds = favs.filter((f) => f.itemType === 'place').map((f) => f.itemId);
  const [recipes, places, { limits }] = await Promise.all([
    prisma.generatedRecipe.findMany({ where: { id: { in: recipeIds }, userId } }),
    prisma.place.findMany({ where: { id: { in: placeIds } } }),
    planFor(userId),
  ]);
  const rById = new Map(recipes.map((r) => [r.id, r]));
  const pById = new Map(places.map((p) => [p.id, p]));
  res.json({
    favorites: favs
      .map((f) => {
        if (f.itemType === 'recipe') {
          const r = rById.get(f.itemId);
          return r ? { id: f.id, itemType: 'recipe', itemId: f.itemId, savedAt: f.savedAt, recipe: serialiseRecipe(r) } : null;
        }
        if (f.itemType === 'place') {
          const p = pById.get(f.itemId);
          return p
            ? {
                id: f.id, itemType: 'place', itemId: f.itemId, savedAt: f.savedAt,
                place: { id: p.id, name: p.name, isDemo: p.isDemo, cuisine: p.cuisine, city: p.city, address: p.address, priceLevel: p.priceLevel, closedPermanently: p.businessStatus === 'CLOSED_PERMANENTLY', fetchedAt: p.fetchedAt },
              }
            : null;
        }
        return { id: f.id, itemType: f.itemType, itemId: f.itemId, savedAt: f.savedAt, metadata: f.metadata };
      })
      .filter(Boolean),
    limit: limits.favourites,
    count: favs.length,
  });
});

router.post('/', async (req: AuthRequest, res: Response) => {
  const userId = req.userId!;
  const body = z.object({ itemType: z.enum(['recipe', 'place']), itemId: z.string().min(1).max(40), metadata: z.record(z.unknown()).optional() }).safeParse(req.body);
  if (!body.success) return void res.status(400).json({ error: 'itemType and itemId are required' });
  const { itemType, itemId } = body.data;

  // Ownership / existence: you can only save your own recipes and known places.
  if (itemType === 'recipe' && !(await prisma.generatedRecipe.findFirst({ where: { id: itemId, userId }, select: { id: true } }))) {
    return void res.status(404).json({ error: 'Recipe not found' });
  }
  if (itemType === 'place' && !(await prisma.place.findUnique({ where: { id: itemId }, select: { id: true } }))) {
    return void res.status(404).json({ error: 'Place not found' });
  }
  const existing = await prisma.favorite.findUnique({ where: { userId_itemType_itemId: { userId, itemType, itemId } } });
  if (existing) return void res.json({ favorite: existing });

  const { limits, plan } = await planFor(userId);
  if (limits.favourites !== null && (await prisma.favorite.count({ where: { userId } })) >= limits.favourites) {
    return void res.status(402).json({ error: `The free plan keeps ${limits.favourites} saved items. Remove one, or try Reserve.`, code: 'limit_favourites', plan, limit: limits.favourites });
  }
  try {
    const favorite = await prisma.favorite.create({ data: { userId, itemType, itemId, metadata: (body.data.metadata ?? Prisma.JsonNull) as Prisma.InputJsonValue } });
    track(userId, 'saved', { itemType });
    res.status(201).json({ favorite });
  } catch (e) {
    // Concurrent double-tap: the unique index wins, return the existing row.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      return void res.json({ favorite: await prisma.favorite.findUnique({ where: { userId_itemType_itemId: { userId, itemType, itemId } } }) });
    }
    throw e;
  }
});

router.delete('/item/:itemType/:itemId', async (req: AuthRequest, res: Response) => {
  const r = await prisma.favorite.deleteMany({ where: { userId: req.userId!, itemType: req.params.itemType, itemId: req.params.itemId } });
  res.json({ success: true, removed: r.count });
});

router.delete('/:id', async (req: AuthRequest, res: Response) => {
  const r = await prisma.favorite.deleteMany({ where: { id: req.params.id, userId: req.userId! } });
  if (!r.count) return void res.status(404).json({ error: 'Favorite not found' });
  res.json({ success: true });
});

export default router;
