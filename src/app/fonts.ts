import localFont from "next/font/local";

// Self-hosted, Latin-subset variable fonts (see ./fonts/README.md). Nothing is
// fetched at build time. Jost lives in ./specimen/fonts.ts: only the /specimen
// comparison shows it.

/**
 * Archivo: the site family, display and text. Variable in weight (400–700)
 * and width (100–125%): display and section titles set
 * `font-stretch: var(--stretch-display)` (125%), text stays at 100%.
 * Preloaded because the hero headline is the LCP.
 *
 * `adjustFontFallback: false`: next/font would size one Arial fallback for
 * the default width (100%), which is about a fifth narrower than the wide
 * display. tokens.css defines two tuned fallbacks instead (text and display),
 * so a late swap neither re-wraps nor shifts the headline.
 */
export const archivo = localFont({
  src: "./fonts/archivo-latin-var.woff2",
  weight: "400 700",
  style: "normal",
  display: "swap",
  preload: true,
  variable: "--font-sans",
  adjustFontFallback: false,
  declarations: [{ prop: "font-stretch", value: "100% 125%" }],
});

/**
 * JetBrains Mono: HUD labels only (codes, dates, counts, places).
 * `adjustFontFallback: false` for the same reason as Archivo: next/font's
 * fallback is proportional Arial, so every HUD label changed width on swap.
 * tokens.css falls back to Courier New, whose advance (0.6 em) equals
 * JetBrains Mono's, so the labels keep their exact width.
 */
export const jetbrainsMono = localFont({
  src: "./fonts/jetbrains-mono-latin-var.woff2",
  weight: "100 800",
  style: "normal",
  display: "swap",
  preload: false,
  variable: "--font-mono",
  adjustFontFallback: false,
});
