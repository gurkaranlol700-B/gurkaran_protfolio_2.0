/**
 * The site's own fonts and colour tokens, inlined for the HTML that
 * Playwright renders (typographic covers, the OG card, the Cambrian
 * composition). Inlining as data: URIs means the pages need no server and no
 * file:// font loading (which Chromium treats as cross-origin).
 */
import { readFileSync } from "node:fs";
import path from "node:path";

const FONT_DIR = path.join(process.cwd(), "src", "app", "fonts");

function dataUri(file: string): string {
  const b64 = readFileSync(path.join(FONT_DIR, file)).toString("base64");
  return `data:font/woff2;base64,${b64}`;
}

/** @font-face rules for Archivo (wght 400-700, wdth 100-125) and JetBrains Mono. */
export function fontFaceCss(): string {
  return `
@font-face {
  font-family: "Archivo";
  src: url("${dataUri("archivo-latin-var.woff2")}") format("woff2");
  font-weight: 400 700;
  font-stretch: 100% 125%;
  font-display: block;
}
@font-face {
  font-family: "JetBrains Mono";
  src: url("${dataUri("jetbrains-mono-latin-var.woff2")}") format("woff2");
  font-weight: 100 800;
  font-display: block;
}`;
}

/** The exact tokens from src/styles/tokens.css (paper, ink, night, coral). */
export const TOKEN_CSS = `
:root {
  --paper: oklch(96.5% 0.004 260);
  --ink: oklch(16% 0.01 260);
  --night: oklch(12% 0.012 265);
  --coral: oklch(68% 0.2 33);
  --hairline: oklch(16% 0.01 260 / 0.14);
  --muted: oklch(16% 0.01 260 / 0.58);
}`;

/** Escapes text for HTML element content and attribute values. */
export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Replaces every `{{KEY}}` in `template`; throws on a key left unfilled. */
export function fillTemplate(
  template: string,
  values: Record<string, string>
): string {
  const out = template.replace(/\{\{([A-Z0-9_]+)\}\}/g, (_m, key: string) => {
    if (!(key in values)) throw new Error(`template key {{${key}}} not given`);
    return values[key];
  });
  return out;
}
