/**
 * Persistence for the taste engine. The FlavorGenome and CulinaryIdentityGenome
 * tables hold the *current* computed view (kept for compatibility with existing
 * screens); TasteAnswers + TasteEvidence are the source of truth.
 */
import { Prisma } from '@prisma/client';
import { EMPTY_ANSWERS, type OnboardingAnswers, type TasteProfileView } from '@paliato/shared-types';
import prisma from '../../lib/prisma';
import {
  BEHAVIOUR_AXES,
  ENGINE_VERSION,
  FLAVOR_COLUMN,
  FLAVOR_DIMS,
  FLAVOR_EXAMPLES,
  FLAVOR_LABEL,
  cuisineLabel,
  toDisplay,
  type FlavorDim,
} from './dimensions';
import { computeProfile, flavorPersonality, type ComputedProfile, type EvidenceRow } from './profile';
import { identityBySlug } from './identity';

export async function loadAnswers(userId: string): Promise<OnboardingAnswers | null> {
  const row = await prisma.tasteAnswers.findUnique({ where: { userId } });
  if (row) return { ...EMPTY_ANSWERS, ...(row.answers as unknown as OnboardingAnswers) };

  // Legacy accounts (onboarded before the taste engine): treat their stored
  // slider values as stated detailed adjustments so nothing they told us is lost.
  const [legacyFlavor, dietary] = await Promise.all([
    prisma.flavorGenome.findUnique({ where: { userId } }),
    prisma.dietaryProfile.findUnique({ where: { userId } }),
  ]);
  if (!legacyFlavor) return null;
  const fineTune: Partial<Record<FlavorDim, number>> = {};
  for (const d of FLAVOR_DIMS) fineTune[d] = (legacyFlavor as unknown as Record<string, number>)[FLAVOR_COLUMN[d]];
  return {
    ...EMPTY_ANSWERS,
    dietary: dietary?.restrictions ?? [],
    dislikes: dietary?.dislikes ?? [],
    allergies: dietary?.allergies ?? [],
    fineTune,
  };
}

export async function loadEvidence(userId: string): Promise<EvidenceRow[]> {
  return prisma.tasteEvidence.findMany({ where: { userId, revokedAt: null }, orderBy: { createdAt: 'asc' } });
}

export async function loadProfile(userId: string): Promise<ComputedProfile | null> {
  const answers = await loadAnswers(userId);
  if (!answers) return null;
  return computeProfile(answers, await loadEvidence(userId));
}

/** Writes the computed view and snapshots it when something material changed. */
export async function persistProfile(
  userId: string,
  reason: string,
  evidenceIds: string[] = []
): Promise<ComputedProfile | null> {
  const p = await loadProfile(userId);
  if (!p) return null;

  const flavorData: Record<string, unknown> = {
    dominantFlavors: p.dominant.map((d) => FLAVOR_LABEL[d]),
    flavorPersonality: flavorPersonality(p),
    confidence: p.confidence as unknown as Prisma.InputJsonValue,
    textures: p.textures as unknown as Prisma.InputJsonValue,
    engineVersion: ENGINE_VERSION,
  };
  for (const d of FLAVOR_DIMS) flavorData[FLAVOR_COLUMN[d]] = Math.round(p.flavor[d] * 10) / 10;

  const cuisineAffinity = Object.entries(p.cuisines).sort((a, b) => b[1] - a[1]).filter(([, s]) => s >= 55).map(([c]) => c);
  const identityData = {
    identityTitle: p.identity.title,
    identitySubtitle: p.identity.portrait,
    identitySlug: p.identity.slug,
    secondarySlug: p.secondary?.slug ?? null,
    cuisineAffinity,
    adventurousness: p.behaviour.adventurousness,
    comfortVsNovelty: p.behaviour.comfortVsNovelty,
    luxuryVsRustic: p.behaviour.luxuryVsRustic,
    complexityTolerance: p.behaviour.complexityTolerance,
    socialVsSolitary: p.behaviour.socialVsSolitary,
    ritualVsSpontaneity: p.behaviour.ritualVsSpontaneity,
    finingDiningAffinity: p.behaviour.finingDiningAffinity,
    diningAtmospherePreference: p.identity.settings,
    moodFoodRelationship: '',
    evolutionNote: '',
    traits: { traits: p.identity.traits, why: p.why } as unknown as Prisma.InputJsonValue,
    engineVersion: ENGINE_VERSION,
  };

  const previous = await prisma.genomeSnapshot.findFirst({ where: { userId, type: 'taste' }, orderBy: { createdAt: 'desc' } });
  await prisma.$transaction([
    prisma.flavorGenome.upsert({
      where: { userId },
      create: { ...(flavorData as Prisma.FlavorGenomeUncheckedCreateInput), userId },
      update: flavorData as Prisma.FlavorGenomeUncheckedUpdateInput,
    }),
    prisma.culinaryIdentityGenome.upsert({ where: { userId }, create: { userId, ...identityData }, update: identityData }),
  ]);

  const snap = snapshotData(p);
  const prev = previous?.data as unknown as ReturnType<typeof snapshotData> | undefined;
  const changed =
    !prev ||
    prev.identity !== snap.identity ||
    FLAVOR_DIMS.some((d) => Math.abs((prev.flavor?.[d] ?? 0) - snap.flavor[d]) >= 1) ||
    Object.keys({ ...snap.cuisines, ...(prev.cuisines ?? {}) }).some((c) => Math.abs((prev.cuisines?.[c] ?? 0) - (snap.cuisines[c] ?? 0)) >= 1);
  if (changed) {
    await prisma.genomeSnapshot.create({
      data: {
        userId,
        type: 'taste',
        data: { ...snap, reason, evidenceIds, engineVersion: ENGINE_VERSION } as unknown as Prisma.InputJsonValue,
      },
    });
  }
  return p;
}

export function snapshotData(p: ComputedProfile) {
  const flavor = {} as Record<FlavorDim, number>;
  for (const d of FLAVOR_DIMS) flavor[d] = Math.round(p.flavor[d] * 10) / 10;
  return {
    flavor,
    confidence: p.confidence,
    identity: p.identity.slug,
    secondary: p.secondary?.slug ?? null,
    cuisines: Object.fromEntries(Object.entries(p.cuisines).map(([k, v]) => [k, Math.round(v)])),
    textures: p.textures,
  };
}

export interface NewEvidence {
  kind: 'stated' | 'correction' | 'feedback' | 'reaction' | 'behaviour' | 'context' | 'save';
  source: string;
  sourceId?: string | null;
  dimension: string;
  delta: number;
  weight: number;
  note?: string | null;
  idempotencyKey?: string | null;
}

/** Adds evidence (deduplicated by idempotency key) and returns created ids. */
export async function addEvidence(userId: string, rows: NewEvidence[]): Promise<string[]> {
  const ids: string[] = [];
  for (const r of rows) {
    if (r.idempotencyKey) {
      const existing = await prisma.tasteEvidence.findUnique({ where: { idempotencyKey: r.idempotencyKey } });
      if (existing) {
        if (existing.userId === userId) ids.push(existing.id);
        continue;
      }
    }
    const created = await prisma.tasteEvidence.create({
      data: { userId, ...r, sourceId: r.sourceId ?? null, note: r.note ?? null, idempotencyKey: r.idempotencyKey ?? null, engineVersion: ENGINE_VERSION },
    });
    ids.push(created.id);
  }
  return ids;
}

export async function revokeEvidenceForSource(userId: string, source: string, sourceId: string): Promise<number> {
  const r = await prisma.tasteEvidence.updateMany({
    where: { userId, source, sourceId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return r.count;
}

// ─── view model ─────────────────────────────────────────────────────────────

export async function profileView(userId: string, p: ComputedProfile): Promise<TasteProfileView> {
  const dietary = await prisma.dietaryProfile.findUnique({ where: { userId } });
  const cuisineAffinity = Object.entries(p.cuisines)
    .sort((a, b) => b[1] - a[1])
    .filter(([, s]) => s >= 55)
    .slice(0, 8)
    .map(([c, s]) => ({ cuisine: c, label: cuisineLabel(c), strength: (s >= 78 ? 'strong' : s >= 65 ? 'growing' : 'curious') as 'strong' | 'growing' | 'curious' }));
  const sec = p.secondary ? identityBySlug(p.secondary.slug) : null;
  return {
    engineVersion: ENGINE_VERSION,
    identity: {
      slug: p.identity.slug,
      title: p.identity.title,
      portrait: p.identity.portrait,
      secondary: sec ? { slug: sec.slug, title: sec.title } : null,
      traits: p.identity.traits,
      cuisineAffinity,
      settings: p.identity.settings,
      why: p.why,
    },
    flavor: {
      axes: FLAVOR_DIMS.map((d) => ({
        dim: d,
        label: FLAVOR_LABEL[d],
        score: p.confidence[d] > 0 ? toDisplay(p.flavor[d]) : null,
        confidence: p.confidence[d],
        plain: FLAVOR_EXAMPLES[d].plain,
        foods: FLAVOR_EXAMPLES[d].foods,
      })),
      dominant: p.dominant.map((d) => FLAVOR_LABEL[d]),
      lessFavoured: p.lessFavoured.map((d) => FLAVOR_LABEL[d]),
      uncertain: p.uncertain.map((d) => FLAVOR_LABEL[d]),
      personality: flavorPersonality(p),
      textures: Object.entries(p.textures).map(([texture, score]) => ({ texture, score: toDisplay(score) })),
    },
    dietary: {
      allergies: dietary?.allergies ?? [],
      dietary: dietary?.restrictions ?? [],
      dislikes: dietary?.dislikes ?? [],
      noneConfirmed: dietary?.noneConfirmed ?? false,
    },
    updatedAt: new Date().toISOString(),
  };
}

export { BEHAVIOUR_AXES };
