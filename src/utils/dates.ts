const MONTHS_ES = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];

export function isIsoDate(value: string | undefined | null): value is string {
  if (!value) return false;
  return /^\d{4}-\d{2}-\d{2}$/.test(value.trim());
}

function parseIsoParts(iso: string): { y: number; m: number; d: number } | null {
  if (!isIsoDate(iso)) return null;
  const [yStr, mStr, dStr] = iso.trim().split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return { y, m, d };
}

export function addDaysIso(iso: string, days: number): string {
  const parts = parseIsoParts(iso);
  if (!parts) return '';
  const dt = new Date(Date.UTC(parts.y, parts.m - 1, parts.d + days));
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Computes the week start ISO date (YYYY-MM-DD) from the flock's week-18 startDate.
 */
export function computeWeekStartIso(
  flockStartDate: string | undefined,
  ageWeek: number
): string {
  if (!isIsoDate(flockStartDate)) return '';
  return addDaysIso(flockStartDate, (ageWeek - 18) * 7);
}

/**
 * Resolves the effective start ISO date for a weekly record:
 * - If dateLabel already holds an ISO date (YYYY-MM-DD), use it.
 * - Otherwise derive it automatically from flock.startDate + (ageWeek - 18) * 7 days.
 */
export function resolveWeekStartIso(
  recordDateLabel: string | undefined,
  flockStartDate: string | undefined,
  ageWeek: number
): string {
  if (isIsoDate(recordDateLabel)) return recordDateLabel.trim();
  return computeWeekStartIso(flockStartDate, ageWeek);
}

/**
 * Formats a 7-day weekly range cleanly in Spanish, e.g.:
 * - "14–20 dic 2026"
 * - "28 dic 2026 – 3 ene 2027"
 * - "29 sep – 5 oct 2025"
 */
export function formatWeekDateRange(
  startIso: string | undefined,
  fallbackLabel?: string
): string {
  const startParts = startIso ? parseIsoParts(startIso) : null;
  if (!startParts) {
    return fallbackLabel && fallbackLabel.trim() ? fallbackLabel : 'Sin fecha';
  }
  const endIso = addDaysIso(startIso!, 6);
  const endParts = parseIsoParts(endIso);
  if (!endParts) return startIso!;

  const m1 = MONTHS_ES[startParts.m - 1];
  const m2 = MONTHS_ES[endParts.m - 1];

  if (startParts.y === endParts.y && startParts.m === endParts.m) {
    return `${startParts.d}–${endParts.d} ${m1} ${startParts.y}`;
  }
  if (startParts.y === endParts.y) {
    return `${startParts.d} ${m1} – ${endParts.d} ${m2} ${startParts.y}`;
  }
  return `${startParts.d} ${m1} ${startParts.y} – ${endParts.d} ${m2} ${endParts.y}`;
}

export function formatShortDate(startIso: string | undefined): string {
  const parts = startIso ? parseIsoParts(startIso) : null;
  if (!parts) return '';
  return `${parts.d} ${MONTHS_ES[parts.m - 1]} ${String(parts.y).slice(-2)}`;
}
