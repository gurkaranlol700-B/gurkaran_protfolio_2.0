/** The six work categories. Order here is the display order everywhere. */
export const CODES = ["ai", "auto", "game", "web", "design", "3d"] as const;
export type Code = (typeof CODES)[number];

export const CODE_LABEL: Record<Code, string> = {
  ai: "AI",
  auto: "AUTO",
  game: "GAME",
  web: "WEB",
  design: "DESIGN",
  "3d": "3D",
};

export const CODE_NAME: Record<Code, string> = {
  ai: "AI & Agents",
  auto: "Automation",
  game: "Games",
  web: "Web & SaaS",
  design: "Graphic & Decks",
  "3d": "3D / CGI",
};

/** `formatTag("ai", 1)` -> `"AI//01"`. `n` must be a non-negative integer. */
export function formatTag(code: Code, n: number): string {
  if (!Number.isInteger(n) || n < 0) {
    throw new RangeError(
      `formatTag: n must be a non-negative integer, got ${n}`
    );
  }
  return `${CODE_LABEL[code]}//${String(n).padStart(2, "0")}`;
}
