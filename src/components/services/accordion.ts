// The accordion's state and keyboard rules as plain functions (no React), so
// they are tested without a DOM.

/** The row that is open, or null when every row is shut. */
export type OpenRow = string | null;

/** One row open at a time. Clicking the open row shuts it. */
export function toggleRow(open: OpenRow, id: string): OpenRow {
  return open === id ? null : id;
}

/**
 * Where arrow keys move focus between the row buttons (the optional WAI-ARIA
 * accordion pattern). Up/Down wrap round; Home/End jump to the ends. Returns
 * the id to focus, or null for a key that is not ours (or an unknown row).
 */
export function nextFocus(
  ids: readonly string[],
  from: string,
  key: string
): string | null {
  const at = ids.indexOf(from);
  if (at < 0 || ids.length === 0) return null;
  switch (key) {
    case "ArrowDown":
      return ids[(at + 1) % ids.length];
    case "ArrowUp":
      return ids[(at - 1 + ids.length) % ids.length];
    case "Home":
      return ids[0];
    case "End":
      return ids[ids.length - 1];
    default:
      return null;
  }
}
