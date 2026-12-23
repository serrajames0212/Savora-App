/**
 * Opening-hours evaluation in the venue's local time zone.
 * Periods follow the Google Places shape: day 0 = Sunday, close may wrap past midnight.
 * Unknown hours can never produce a confirmed "open".
 */
export interface HoursPoint {
  day: number;
  hour: number;
  minute: number;
}
export interface HoursPeriod {
  open: HoursPoint;
  close?: HoursPoint | null;
}
export interface OpeningHours {
  periods: HoursPeriod[];
  /** Special dates (YYYY-MM-DD) that are closed all day */
  closedDates?: string[];
}

export type OpenStatus = 'open' | 'closed' | 'unknown';

/** Local wall-clock parts for an instant in an IANA zone. */
export function localParts(at: Date, timeZone: string): { date: string; day: number; minutes: number } {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hour12: false,
  });
  const parts = Object.fromEntries(fmt.formatToParts(at).map((p) => [p.type, p.value]));
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const hour = Number(parts.hour) % 24;
  return { date: `${parts.year}-${parts.month}-${parts.day}`, day: days.indexOf(parts.weekday), minutes: hour * 60 + Number(parts.minute) };
}

/** Converts a local date + "HH:MM" in a zone to a UTC instant. */
export function zonedInstant(date: string, time: string, timeZone: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  let guess = Date.UTC(y, m - 1, d, hh, mm);
  for (let i = 0; i < 3; i++) {
    const p = localParts(new Date(guess), timeZone);
    const [py, pm, pd] = p.date.split('-').map(Number);
    const diff = Date.UTC(py, pm - 1, pd, Math.floor(p.minutes / 60), p.minutes % 60) - Date.UTC(y, m - 1, d, hh, mm);
    if (diff === 0) break;
    guess -= diff;
  }
  return new Date(guess);
}

export function openStatusAt(hours: OpeningHours | null | undefined, at: Date, timeZone: string | null | undefined): OpenStatus {
  if (!hours || !hours.periods || hours.periods.length === 0 || !timeZone) return 'unknown';
  const lp = localParts(at, timeZone);
  if (hours.closedDates?.includes(lp.date)) return 'closed';
  // Always open: single period opening Sunday 00:00 with no close.
  if (hours.periods.length === 1 && !hours.periods[0].close && hours.periods[0].open.day === 0 && hours.periods[0].open.hour === 0) return 'open';
  const week = 7 * 24 * 60;
  const now = lp.day * 24 * 60 + lp.minutes;
  for (const p of hours.periods) {
    if (!p.close) continue;
    const start = p.open.day * 1440 + p.open.hour * 60 + p.open.minute;
    let end = p.close.day * 1440 + p.close.hour * 60 + p.close.minute;
    if (end <= start) end += week;
    for (const t of [now, now + week]) if (t >= start && t < end) return 'open';
  }
  return 'closed';
}

export function describeHours(hours: OpeningHours | null | undefined): string[] {
  if (!hours?.periods?.length) return [];
  const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const pad = (n: number) => String(n).padStart(2, '0');
  const byDay: Record<number, string[]> = {};
  for (const p of hours.periods) {
    const span = p.close ? `${pad(p.open.hour)}:${pad(p.open.minute)}–${pad(p.close.hour)}:${pad(p.close.minute)}` : 'open 24 hours';
    (byDay[p.open.day] ??= []).push(span);
  }
  return [1, 2, 3, 4, 5, 6, 0].map((d) => `${names[d]}: ${byDay[d]?.join(', ') ?? 'closed'}`);
}
