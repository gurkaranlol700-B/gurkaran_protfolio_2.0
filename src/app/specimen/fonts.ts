import localFont from "next/font/local";

/**
 * Archivo with its width axis (62–125%), shown only on /specimen as the
 * "expanded" alternative to Jost. Imported by this route alone, so its
 * @font-face and woff2 never reach any other page.
 */
export const archivo = localFont({
  src: "../fonts/archivo-latin-wdth-var.woff2",
  weight: "100 900",
  style: "normal",
  display: "swap",
  preload: false,
  variable: "--font-archivo",
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
});
