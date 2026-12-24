// Dates are plain 'YYYY-MM-DD' strings and arithmetic is done in UTC, so daylight saving never shifts a week.

const DAY_MS = 86_400_000;
const pad = (n: number) => String(n).padStart(2, '0');

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** Today in the visitor's own time zone. */
export function localToday(now = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Days since 1970-01-01. */
export function dayNumber(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Math.round(Date.UTC(y!, m! - 1, d!) / DAY_MS);
}

export function fromDayNumber(n: number): string {
  const d = new Date(n * DAY_MS);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function isISODate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && fromDayNumber(dayNumber(value)) === value;
}

export const addDays = (iso: string, days: number) => fromDayNumber(dayNumber(iso) + days);
/** Whole days from `from` to `to`. */
export const daysBetween = (from: string, to: string) => dayNumber(to) - dayNumber(from);
/** 0 is Sunday. 1970-01-01 was a Thursday. */
export const weekday = (iso: string) => (((dayNumber(iso) + 4) % 7) + 7) % 7;

/** First day of the budget week that contains `iso`. */
export function weekOf(iso: string, weekStart: number): string {
  return addDays(iso, -((weekday(iso) - weekStart + 7) % 7));
}

export const shortDay = (iso: string) => DAY_NAMES[weekday(iso)]!.slice(0, 3);
export const longDay = (iso: string) => DAY_NAMES[weekday(iso)]!;

/** "Dec 24" */
export function shortDate(iso: string): string {
  const [, m, d] = iso.split('-').map(Number);
  return `${MONTHS[m! - 1]} ${d}`;
}

/** "Dec 24, 2026" */
export const fullDate = (iso: string) => `${shortDate(iso)}, ${iso.slice(0, 4)}`;

/** "Dec 20–26" or "Dec 27–Jan 2" */
export function weekRange(start: string): string {
  const end = addDays(start, 6);
  const a = shortDate(start);
  const b = shortDate(end);
  return a.slice(0, 3) === b.slice(0, 3) ? `${a}–${b.slice(4)}` : `${a}–${b}`;
}
