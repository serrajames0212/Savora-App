/**
 * Privacy-conscious product events. Never pass notes, free text, precise
 * coordinates or dietary details here — only ids, counts and enums.
 */
import { Prisma } from '@prisma/client';
import prisma from './prisma';

export const EVENT_NAMES = [
  'onboarding_started', 'onboarding_completed', 'first_useful_choice', 'recommendation_opened', 'saved',
  'directions_requested', 'reservation_link_opened', 'cooking_started', 'cook_step_completed', 'meal_logged',
  'feedback_given', 'feedback_corrected', 'session_return', 'search_failed', 'generation_failed', 'visit_confirmed', 'genome_redo_started', 'going_here', 'checkin_answered', 'checkin_skipped',
] as const;
export type EventName = (typeof EVENT_NAMES)[number];

export function track(userId: string | null, name: EventName, props: Record<string, string | number | boolean | null> = {}): void {
  prisma.analyticsEvent.create({ data: { userId, name, props: props as Prisma.InputJsonValue } }).catch(() => {});
}
