/**
 * Central model configuration. All language-model calls go through here so
 * that model choice, timeouts, validation, and cost measurement live in one place.
 *
 * The app must work without a key: callers check aiAvailable() and fall back
 * to deterministic code. Models never produce scores, rankings or venue facts.
 */
import Anthropic from '@anthropic-ai/sdk';
import type { ZodType } from 'zod';
import prisma from './prisma';

export const AI_MODEL = process.env.ANTHROPIC_MODEL || 'claude-opus-5-5';
const TIMEOUT_MS = Number(process.env.ANTHROPIC_TIMEOUT_MS || 60000);

/** USD per million tokens, for cost estimates. Unknown models report cost as unknown. */
const PRICING: Record<string, { input: number; output: number }> = {
  'claude-opus-5-5': { input: 4, output: 20 },
  'claude-sonnet-5-5': { input: 2, output: 10 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5 },
};

let client: Anthropic | null = null;
export function aiAvailable(): boolean {
  if (process.env.PALIATO_DISABLE_AI === '1') return false;
  return !!process.env.ANTHROPIC_API_KEY;
}
function getClient(): Anthropic {
  if (!client) client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, timeout: TIMEOUT_MS, maxRetries: 1 });
  return client;
}

export class AiUnavailableError extends Error {}

/**
 * Asks for one JSON object and validates it. Returns null (never throws) when the
 * model is unavailable, times out, or returns something invalid — after `attempts` tries.
 */
export async function callJson<T>(opts: {
  purpose: string;
  system: string;
  user: string;
  schema: ZodType<T>;
  maxTokens?: number;
  attempts?: number;
  userId?: string | null;
}): Promise<{ value: T; ms: number } | null> {
  if (!aiAvailable()) return null;
  const attempts = opts.attempts ?? 2;
  for (let a = 0; a < attempts; a++) {
    const started = Date.now();
    let ok = false;
    let usage: { input_tokens?: number; output_tokens?: number } | undefined;
    try {
      const res = await getClient().messages.create({
        model: AI_MODEL,
        max_tokens: opts.maxTokens ?? 8000,
        system: opts.system,
        messages: [{ role: 'user', content: opts.user }],
      });
      usage = res.usage as typeof usage;
      const block = res.content.find((c) => c.type === 'text');
      if (!block || block.type !== 'text') throw new Error('no text');
      const text = block.text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/i, '').trim();
      const start = text.indexOf('{');
      const end = text.lastIndexOf('}');
      const parsed = opts.schema.safeParse(JSON.parse(text.slice(start, end + 1)));
      if (!parsed.success) throw new Error('schema');
      ok = true;
      return { value: parsed.data, ms: Date.now() - started };
    } catch (err) {
      console.warn(`[ai] ${opts.purpose} attempt ${a + 1} failed: ${err instanceof Error ? err.message : 'error'}`);
    } finally {
      recordAiCall(opts.purpose, Date.now() - started, ok, usage, opts.userId ?? null);
    }
  }
  return null;
}

function recordAiCall(purpose: string, ms: number, ok: boolean, usage: { input_tokens?: number; output_tokens?: number } | undefined, userId: string | null) {
  const price = PRICING[AI_MODEL];
  const cost =
    price && usage?.input_tokens !== undefined
      ? Math.round(((usage.input_tokens * price.input + (usage.output_tokens ?? 0) * price.output) / 1e6) * 1e5) / 1e5
      : null;
  prisma.analyticsEvent
    .create({
      data: {
        userId,
        name: 'ai_call',
        props: { purpose, ms, ok, model: AI_MODEL, inputTokens: usage?.input_tokens ?? null, outputTokens: usage?.output_tokens ?? null, estCostUsd: cost },
      },
    })
    .catch(() => {});
}
