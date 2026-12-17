/**
 * Single source of truth for plans, prices, allowances and checkout.
 * Display prices come from configuration; a plan is only offered when its
 * Stripe price is configured. No yearly offer or saving is shown unless both
 * the price id and amount are configured.
 */
import prisma from '../../lib/prisma';

export interface PlanLimits {
  recipeGenerationsPerDay: number | null; // shared by Cook and Fridge
  citySearchesPerDay: number | null;
  favourites: number | null;
  memoryVaultDays: number | null;
  evolutionHistory: boolean;
}

const num = (v: string | undefined, d: number) => (v !== undefined && v !== '' && !Number.isNaN(Number(v)) ? Number(v) : d);

export const FREE_LIMITS: PlanLimits = {
  recipeGenerationsPerDay: num(process.env.FREE_RECIPES_PER_DAY, 3),
  citySearchesPerDay: num(process.env.FREE_CITY_SEARCHES_PER_DAY, 2),
  favourites: num(process.env.FREE_FAVOURITES, 10),
  memoryVaultDays: num(process.env.FREE_MEMORY_DAYS, 7),
  evolutionHistory: false,
};

export const RESERVE_LIMITS: PlanLimits = {
  recipeGenerationsPerDay: null,
  citySearchesPerDay: null,
  favourites: null,
  memoryVaultDays: null,
  evolutionHistory: true,
};

export interface PlanOffer {
  id: 'monthly' | 'annual';
  amountMinor: number;
  currency: string;
  interval: 'month' | 'year';
  priceId: string;
  /** label for an experiment, e.g. "price test" */
  experiment: string | null;
}

/** Plans actually purchasable in this environment. */
export function configuredOffers(): PlanOffer[] {
  const out: PlanOffer[] = [];
  const currency = (process.env.RESERVE_CURRENCY || 'eur').toLowerCase();
  const monthlyAmount = num(process.env.RESERVE_MONTHLY_AMOUNT_MINOR, 1499);
  if (process.env.STRIPE_MONTHLY_PRICE_ID) {
    out.push({
      id: 'monthly',
      amountMinor: monthlyAmount,
      currency,
      interval: 'month',
      priceId: process.env.STRIPE_MONTHLY_PRICE_ID,
      experiment: process.env.RESERVE_PRICE_EXPERIMENT || (monthlyAmount === 1499 ? 'comparison-build €14.99' : null),
    });
  }
  const annualAmount = process.env.RESERVE_ANNUAL_AMOUNT_MINOR;
  if (process.env.STRIPE_ANNUAL_PRICE_ID && annualAmount) {
    out.push({ id: 'annual', amountMinor: Number(annualAmount), currency, interval: 'year', priceId: process.env.STRIPE_ANNUAL_PRICE_ID, experiment: null });
  }
  return out;
}

/** What the Reserve page shows when checkout is not configured: the price under test, clearly labelled. */
export function displayPrice(): { amountMinor: number; currency: string; interval: 'month'; configured: boolean } {
  const offers = configuredOffers();
  const m = offers.find((o) => o.id === 'monthly');
  return {
    amountMinor: m?.amountMinor ?? num(process.env.RESERVE_MONTHLY_AMOUNT_MINOR, 1499),
    currency: m?.currency ?? (process.env.RESERVE_CURRENCY || 'eur'),
    interval: 'month',
    configured: !!m && !!process.env.STRIPE_SECRET_KEY,
  };
}

export const devPlanSwitchEnabled = (): boolean =>
  process.env.NODE_ENV !== 'production' && process.env.PALIATO_DEV_TOOLS === '1';

export async function planFor(userId: string): Promise<{ plan: 'free' | 'reserve'; limits: PlanLimits }> {
  const sub = await prisma.subscription.findUnique({ where: { userId } });
  const active = sub?.status === 'reserve' && (!sub.renewalDate || sub.renewalDate > new Date(Date.now() - 3 * 86400000));
  return active ? { plan: 'reserve', limits: RESERVE_LIMITS } : { plan: 'free', limits: FREE_LIMITS };
}

export const todayKey = (tz?: string | null): string => {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
};

export type Allowance = 'recipe' | 'city';

export async function checkAllowance(userId: string, kind: Allowance): Promise<{ allowed: boolean; used: number; limit: number | null }> {
  const { limits } = await planFor(userId);
  const limit = kind === 'recipe' ? limits.recipeGenerationsPerDay : limits.citySearchesPerDay;
  const usage = await prisma.dailyUsage.findUnique({ where: { userId_date: { userId, date: todayKey() } } });
  const used = kind === 'recipe' ? usage?.recipeGenerations ?? 0 : usage?.citySearches ?? 0;
  return { allowed: limit === null || used < limit, used, limit };
}

/** Consume only after a successful, delivered result. */
export async function consumeAllowance(userId: string, kind: Allowance): Promise<void> {
  const date = todayKey();
  await prisma.dailyUsage.upsert({
    where: { userId_date: { userId, date } },
    update: kind === 'recipe' ? { recipeGenerations: { increment: 1 } } : { citySearches: { increment: 1 } },
    create: { userId, date, recipeGenerations: kind === 'recipe' ? 1 : 0, citySearches: kind === 'city' ? 1 : 0 },
  });
}
