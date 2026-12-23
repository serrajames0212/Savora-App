import Stripe from 'stripe';

let client: Stripe | null = null;

/**
 * Stripe client, created only when a key is configured. Outside production a
 * live key is refused so a local or staging build can never take a real charge.
 */
export function stripeClient(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  if (key.startsWith('sk_live_') && process.env.NODE_ENV !== 'production') {
    console.warn('[stripe] live key ignored outside production');
    return null;
  }
  client ??= new Stripe(key, { apiVersion: '2023-10-16' });
  return client;
}
