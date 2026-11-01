import localFont from "next/font/local";

/**
 * Jost, kept only for the /specimen comparison (the owner chose Archivo on
 * 2026-11-01). Imported by this route alone, so its @font-face and woff2
 * never reach any other page.
 */
export const jost = localFont({
  src: "../fonts/jost-latin-var.woff2",
  weight: "100 900",
  style: "normal",
  display: "swap",
  preload: false,
  variable: "--font-jost",
});
