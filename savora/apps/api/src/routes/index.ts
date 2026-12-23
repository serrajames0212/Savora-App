import { Router } from 'express';
import authRouter from './auth';
import accountRouter from './account';
import tasteRouter from './taste';
import dietaryRouter from './dietary';
import homeRouter from './home';
import recipeRouter from './recipe';
import ingredientsRouter from './ingredients';
import discoveryRouter, { placesRouter } from './discovery';
import favoritesRouter from './favorites';
import memoryRouter from './memory';
import subscriptionRouter from './subscription';
import exportRouter from './export';
import profileRouter from './profile';
import shoppingRouter from './shopping';
import communityRouter from './community';
import mealLogRouter from './mealLog';
import checkinsRouter from './checkins';
import { authMiddleware, AuthRequest } from '../middleware/auth';
import { EVENT_NAMES, track, type EventName } from '../lib/events';

const router = Router();

router.use('/auth', authRouter);
router.use('/account', accountRouter);
router.use('/taste', tasteRouter);
router.use('/dietary', dietaryRouter);
router.use('/home', homeRouter);
router.use('/recipe', recipeRouter);
router.use('/ingredients', ingredientsRouter);
router.use('/discovery', discoveryRouter);
router.use('/places', placesRouter);
router.use('/favorites', favoritesRouter);
router.use('/memory', memoryRouter);
router.use('/subscription', subscriptionRouter);
router.use('/export', exportRouter);
router.use('/profile', profileRouter);
router.use('/shopping', shoppingRouter);
router.use('/community', communityRouter);
router.use('/meal-log', mealLogRouter);
router.use('/checkins', checkinsRouter);

/** Client-side product events, restricted to the whitelist and enum-only props. */
router.post('/events', authMiddleware, (req: AuthRequest, res) => {
  const name = String(req.body?.name ?? '') as EventName;
  if (!(EVENT_NAMES as readonly string[]).includes(name)) return void res.status(400).json({ error: 'Unknown event' });
  const props: Record<string, string | number | boolean | null> = {};
  for (const [k, v] of Object.entries((req.body?.props ?? {}) as Record<string, unknown>).slice(0, 8)) {
    if (typeof v === 'number' || typeof v === 'boolean' || v === null || (typeof v === 'string' && v.length <= 40)) props[k.slice(0, 30)] = v as string | number | boolean | null;
  }
  track(req.userId!, name, props);
  res.json({ ok: true });
});

export default router;
