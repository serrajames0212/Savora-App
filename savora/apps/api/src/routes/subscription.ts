/**
 * Reserve. Prices and limits come from services/billing/plans.ts. Only plans
 * with a configured Stripe price are offered; a local plan switch exists for
 * testing when PALIATO_DEV_TOOLS=1 outside production (no payment involved).
 */
import express, { Router, Request, Response } from 'express';
import { z } from 'zod';
import type Stripe from 'stripe';
import { authMiddleware, AuthRequest } from '../middleware/auth';
import { stripeClient } from '../lib/stripe';
import prisma from '../lib/prisma';
import { FREE_LIMITS, RESERVE_LIMITS, checkAllowance, configuredOffers, devPlanSwitchEnabled, displayPrice, planFor } from '../services/billing/plans';

const router = Router();

router.get('/plans', authMiddleware, async (req: AuthRequest, res: Response) => {
  const userId = req.userId!;
  const [{ plan }, recipe, city, favourites] = await Promise.all([
    planFor(userId),
    checkAllowance(userId, 'recipe'),
    checkAllowance(userId, 'city'),
    prisma.favorite.count({ where: { userId } }),
  ]);
  const offers = stripeClient() ? configuredOffers().map(({ priceId: _p, ...o }) => o) : [];
  res.json({
    plan,
    limits: { free: FREE_LIMITS, reserve: RESERVE_LIMITS },
    usage: { recipe: { used: recipe.used, limit: recipe.limit }, city: { used: city.used, limit: city.limit }, favourites: { used: favourites, limit: plan === 'free' ? FREE_LIMITS.favourites : null } },
    offers,
    price: displayPrice(),
    checkoutAvailable: offers.length > 0,
    devPlanSwitch: devPlanSwitchEnabled(),
  });
});

router.get('/status', authMiddleware, async (req: AuthRequest, res: Response) => {
  const sub = await prisma.subscription.findUnique({ where: { userId: req.userId! } });
  const { plan } = await planFor(req.userId!);
  res.json({ status: plan, renewalDate: sub?.renewalDate?.toISOString() ?? null });
});

router.post('/checkout', authMiddleware, async (req: AuthRequest, res: Response) => {
  const userId = req.userId!;
  const body = z.object({ plan: z.enum(['monthly', 'annual']).default('monthly') }).safeParse(req.body ?? {});
  const stripe = stripeClient();
  const offer = configuredOffers().find((o) => o.id === (body.success ? body.data.plan : 'monthly'));
  if (!stripe || !offer) return void res.status(503).json({ error: 'Checkout is not configured in this environment.', code: 'checkout_unavailable' });
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return void res.status(404).json({ error: 'User not found' });
  const front = process.env.FRONTEND_URL ?? 'http://localhost:3000';
  const session = await stripe.checkout.sessions.create({
    mode: 'subscription',
    customer_email: user.email,
    line_items: [{ price: offer.priceId, quantity: 1 }],
    success_url: `${front}/profile/subscription?success=true`,
    cancel_url: `${front}/profile/subscription?canceled=true`,
    client_reference_id: user.id,
    metadata: { userId: user.id, experiment: offer.experiment ?? '' },
  });
  res.json({ url: session.url });
});

router.post('/portal', authMiddleware, async (req: AuthRequest, res: Response) => {
  const stripe = stripeClient();
  const sub = await prisma.subscription.findUnique({ where: { userId: req.userId! } });
  if (!stripe || !sub?.stripeCustomerId) return void res.status(503).json({ error: 'Billing management is not available here.', code: 'portal_unavailable' });
  const s = await stripe.billingPortal.sessions.create({ customer: sub.stripeCustomerId, return_url: `${process.env.FRONTEND_URL ?? 'http://localhost:3000'}/profile/subscription` });
  res.json({ url: s.url });
});

/** Local testing only: switch plan without payment. */
router.post('/dev-switch', authMiddleware, async (req: AuthRequest, res: Response) => {
  if (!devPlanSwitchEnabled()) return void res.status(404).json({ error: 'Not found' });
  const body = z.object({ plan: z.enum(['free', 'reserve']) }).safeParse(req.body);
  if (!body.success) return void res.status(400).json({ error: 'plan must be free or reserve' });
  await prisma.subscription.upsert({
    where: { userId: req.userId! },
    create: { userId: req.userId!, status: body.data.plan },
    update: { status: body.data.plan, renewalDate: null },
  });
  res.json({ plan: body.data.plan, note: 'Local test switch. No payment was taken.' });
});

// POST /api/webhooks/stripe: raw body, signature verified, each event processed once.
export function createStripeWebhookRouter(): Router {
  const webhookRouter = Router();
  webhookRouter.post('/stripe', express.raw({ type: 'application/json' }), async (req: Request, res: Response) => {
    const stripe = stripeClient();
    const secret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!stripe || !secret) return void res.status(503).json({ error: 'Webhooks not configured' });
    let event: Stripe.Event;
    try {
      event = stripe.webhooks.constructEvent(req.body as Buffer, req.headers['stripe-signature'] as string, secret);
    } catch {
      return void res.status(400).json({ error: 'Invalid signature' });
    }
    try {
      await prisma.processedWebhook.create({ data: { id: event.id, type: event.type } });
    } catch {
      return void res.json({ received: true, duplicate: true });
    }
    try {
      if (event.type === 'checkout.session.completed') {
        const session = event.data.object as Stripe.Checkout.Session;
        const userId = session.metadata?.userId ?? session.client_reference_id;
        if (userId) {
          let renewalDate: Date | null = null;
          if (session.subscription) {
            const sub = await stripe.subscriptions.retrieve(session.subscription as string);
            renewalDate = new Date(sub.current_period_end * 1000);
          }
          const data = { status: 'reserve', stripeCustomerId: (session.customer as string) ?? null, renewalDate };
          await prisma.subscription.upsert({ where: { userId }, update: data, create: { userId, ...data } });
        }
      } else if (event.type === 'customer.subscription.updated' || event.type === 'customer.subscription.deleted') {
        const s = event.data.object as Stripe.Subscription;
        const active = event.type === 'customer.subscription.updated' && ['active', 'trialing', 'past_due'].includes(s.status);
        await prisma.subscription.updateMany({
          where: { stripeCustomerId: s.customer as string },
          data: active ? { status: 'reserve', renewalDate: new Date(s.current_period_end * 1000) } : { status: 'free', renewalDate: null },
        });
      }
    } catch (err) {
      // Let Stripe retry: forget the event id so the retry is processed.
      await prisma.processedWebhook.delete({ where: { id: event.id } }).catch(() => {});
      console.error('[webhook] handler error', err instanceof Error ? err.message : err);
      return void res.status(500).json({ error: 'handler error' });
    }
    res.json({ received: true });
  });
  return webhookRouter;
}

export default router;
