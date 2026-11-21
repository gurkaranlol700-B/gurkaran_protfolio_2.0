// Pure formatting for the footer's tiny legal row.

const MONTHS = [
  "JAN",
  "FEB",
  "MAR",
  "APR",
  "MAY",
  "JUN",
  "JUL",
  "AUG",
  "SEP",
  "OCT",
  "NOV",
  "DEC",
] as const;

/**
 * `YYYY-MM-DD` (getLastSynced's format) -> "31 OCT 2026", in the mono HUD
 * voice: two-digit day, English month code, no locale or time zone involved.
 * Null for null or for anything that is not a real calendar day.
 */
export function formatSyncedDate(iso: string | null): string | null {
  if (iso === null) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return `${String(day).padStart(2, "0")} ${MONTHS[month - 1]} ${year}`;
}

export type LegalParts = {
  year: number;
  name: string;
  studio: string;
  /** getLastSynced(): `YYYY-MM-DD`, or null when nothing is dated. */
  lastSynced: string | null;
};

/**
 * The row's items, for HudMeta (which puts " · " between them):
 * "© 2026 Gurkaran", "Boost Channel", then "last synced 31 OCT 2026" only
 * when there is a date. No date: the fragment is left out entirely.
 */
export function legalItems({
  year,
  name,
  studio,
  lastSynced,
}: LegalParts): string[] {
  const synced = formatSyncedDate(lastSynced);
  return [
    `© ${year} ${name}`,
    studio,
    ...(synced ? [`last synced ${synced}`] : []),
  ];
}
