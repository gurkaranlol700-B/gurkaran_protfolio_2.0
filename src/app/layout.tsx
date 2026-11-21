import type { Metadata } from "next";
import { Intro } from "@/components/intro/Intro";
import { INTRO_HEAD_SCRIPT } from "@/components/intro/head-script";
import { getPublicProjects } from "@/lib/content.server";
import { archivo, jetbrainsMono } from "./fonts";
import "@/styles/tokens.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Gurkaran",
  description:
    "Portfolio of Gurkaran — AI, automation, games, web, design and 3D.",
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL ??
      "https://gurkaran-portfolio-psi.vercel.app"
  ),
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  // public + no-link projects; hidden ones never leave the content layer
  const projectCount = getPublicProjects().length;

  return (
    // suppressHydrationWarning: the head script may add data-intro="play" to
    // <html> before React hydrates it
    <html
      lang="en"
      className={`${archivo.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        {/* Before the first paint: decides whether the intro plays (no imports). */}
        <script dangerouslySetInnerHTML={{ __html: INTRO_HEAD_SCRIPT }} />
      </head>
      <body>
        {children}
        {/* After the page, so its listeners (the engine) exist when intro:start fires. */}
        <Intro projectCount={projectCount} />
      </body>
    </html>
  );
}
