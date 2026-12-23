/**
 * Home summary: deterministic, one request, no model calls. Branded opening,
 * the two genome cards, Tonight Feels Like suggestion, one Today's Taste
 * Reflection, a compact journey, what Paliato learned since last time, and
 * anything to resume.
 */
import { Router, Response } from 'express';
import prisma from '../lib/prisma';
import { authMiddleware, AuthRequest } from '../middleware/auth';
import { track } from '../lib/events';
import { loadProfile, profileView } from '../services/taste/store';
import { describeEvidence } from '../services/taste/learning';
import { FLAVOR_EXAMPLES, FLAVOR_LABEL, type FlavorDim } from '../services/taste/dimensions';
import { MOOD_INFO } from './recipe';

const router = Router();
router.use(authMiddleware);

/** Each reflection is a true statement about the stored profile plus a practical idea. */
const REFLECTION_IDEA: Record<FlavorDim, string> = {
  acidity: 'finish tonight’s plate with lemon or a splash of vinegar just before serving.',
  umami: 'a spoon of miso, anchovy or parmesan will add the depth you go for.',
  salt: 'season in layers and finish with flaky salt at the table.',
  sweet: 'roast vegetables hard so their own sugars caramelise.',
  bitter: 'a handful of bitter leaves or a char on greens will balance a rich dish.',
  richness: 'a knob of butter stirred in at the end does more than a cream sauce.',
  heat: 'add chilli at two stages: early for warmth, at the end for brightness.',
  smokeChar: 'let one element take real colour in a very hot pan.',
  aromaticSpice: 'toast whole spices in the oil before anything else goes in.',
  aromaticIntensity: 'tear in soft herbs right at the end, not during cooking.',
  mineralClean: 'keep one element raw and cold for contrast.',
  fermentation: 'something pickled or fermented on the side will sharpen the whole plate.',
};

function reflection(dominant: FlavorDim[], uncertain: FlavorDim[], dayIndex: number) {
  if (!dominant.length) {
    const d = uncertain[dayIndex % Math.max(1, uncertain.length)];
    return d
      ? { title: 'Still learning', text: `We do not know much about how you feel about ${FLAVOR_LABEL[d].toLowerCase()} yet. Logging a meal that features it will tell us.` }
      : { title: 'Balanced', text: 'No single flavour dominates your profile. Follow the mood tonight.' };
  }
  const d = dominant[dayIndex % dominant.length];
  return { title: FLAVOR_LABEL[d], text: `${FLAVOR_LABEL[d]} is one of your strongest pulls (${FLAVOR_EXAMPLES[d].plain}). Tonight, ${REFLECTION_IDEA[d]}`, dimension: d };
}

router.get('/summary', async (req: AuthRequest, res: Response) => {
  const userId = req.userId!;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { name: true, onboardingComplete: true } });
  if (!user) return void res.status(404).json({ error: 'Not found' });
  const p = await loadProfile(userId);
  if (!p || !user.onboardingComplete) return void res.json({ needsOnboarding: true, name: user.name });

  const since = req.query.since ? new Date(String(req.query.since)) : new Date(Date.now() - 7 * 86400000);
  const [view, meals, recipes, saved, searches, learnedRows, progress, lastSession, unanswered] = await Promise.all([
    profileView(userId, p),
    prisma.mealLog.count({ where: { userId } }),
    prisma.generatedRecipe.count({ where: { userId } }),
    prisma.favorite.count({ where: { userId } }),
    prisma.discoverySession.count({ where: { userId } }),
    prisma.tasteEvidence.findMany({ where: { userId, revokedAt: null, kind: { in: ['feedback', 'reaction', 'correction', 'context'] }, createdAt: { gte: isNaN(+since) ? new Date(0) : since } }, orderBy: { createdAt: 'desc' }, take: 6 }),
    prisma.cookProgress.findFirst({ where: { userId }, orderBy: { updatedAt: 'desc' } }),
    prisma.discoverySession.findFirst({ where: { userId }, orderBy: { createdAt: 'desc' } }),
    prisma.mealLog.findFirst({ where: { userId, feedbackText: null, reaction: { not: null }, loggedAt: { gte: new Date(Date.now() - 3 * 86400000) } }, orderBy: { loggedAt: 'desc' } }),
  ]);
  const resumeRecipe = progress ? await prisma.generatedRecipe.findFirst({ where: { id: progress.recipeId, userId }, select: { id: true, title: true, steps: true } }) : null;
  const dayIndex = Math.floor(Date.now() / 86400000);
  const hour = Number(req.query.hour ?? new Date().getHours());
  let mood = 'comfort';
  if (p.flavor.mineralClean >= 70 || p.flavor.acidity >= 75) mood = 'light';
  if (p.flavor.smokeChar >= 70 || p.flavor.heat >= 70 || p.flavor.aromaticSpice >= 75) mood = 'bold';
  if (p.flavor.umami >= 75 && p.flavor.richness >= 65) mood = 'deep';
  if (hour < 11) mood = 'light';

  track(userId, 'session_return');
  res.json({
    needsOnboarding: false,
    name: user.name,
    identity: { title: view.identity.title, portrait: view.identity.portrait, secondary: view.identity.secondary },
    flavor: { dominant: view.flavor.dominant, personality: view.flavor.personality, axes: view.flavor.axes.map((a) => ({ dim: a.dim, label: a.label, score: a.score, confidence: a.confidence })) },
    tonight: { suggested: mood, ...MOOD_INFO[mood] },
    reflection: reflection(p.dominant, p.uncertain, dayIndex),
    journey: { meals, recipes, saved, searches },
    learned: learnedRows.map(describeEvidence),
    resume: {
      cooking: resumeRecipe && progress && progress.step < ((resumeRecipe.steps as unknown[])?.length ?? 0) ? { recipeId: resumeRecipe.id, title: resumeRecipe.title, step: progress.step } : null,
      discover: lastSession ? { sessionId: lastSession.id, city: (lastSession.city as { label?: string }).label ?? '' } : null,
      followUp: unanswered ? { logId: unanswered.id, name: unanswered.recipeName } : null,
    },
  });
});

export default router;
