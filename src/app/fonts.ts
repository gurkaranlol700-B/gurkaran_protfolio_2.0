import localFont from "next/font/local";

// Self-hosted, Latin-subset variable fonts (see ./fonts/README.md). Nothing is
// fetched at build time. Archivo lives in ./specimen/fonts.ts so only the
// /specimen route ships it.

/** Jost: display and text. Preloaded because the hero headline is the LCP. */
export const jost = localFont({
  src: "./fonts/jost-latin-var.woff2",
  weight: "100 900",
  style: "normal",
  display: "swap",
  preload: true,
  variable: "--font-sans",
});

/** JetBrains Mono: HUD labels only (codes, dates, counts, places). */
export const jetbrainsMono = localFont({
  src: "./fonts/jetbrains-mono-latin-var.woff2",
  weight: "100 800",
  style: "normal",
  display: "swap",
  preload: false,
  variable: "--font-mono",
});
