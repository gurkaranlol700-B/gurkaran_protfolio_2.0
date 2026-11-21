import type { Metadata } from "next";
import { HeroLayout } from "@/components/hero/HeroLayout";
import { HudMeta, Tag, Wordmark } from "@/components/hud";

// TEMPORARY QA route for the Task 6 trailer intro, built while the real shell
// (Task 5: nav, home page) is not on main yet. It stands in for the home
// page: a sticky nav whose wordmark dot carries `data-logo-dot` (the intro's
// FLIP target) and the server-rendered hero h1 the intro reveals. Delete this
// file when the intro is wired into the real home page.

export const metadata: Metadata = {
  title: "Intro QA — Gurkaran",
  robots: { index: false, follow: false },
};

export default function IntroQaPage() {
  return (
    <>
      <header
        style={{
          position: "sticky",
          top: 0,
          zIndex: 50,
          display: "flex",
          alignItems: "center",
          minHeight: 44,
          padding: "var(--space-6) var(--gutter) 0",
        }}
      >
        <span data-logo-dot="">
          <Wordmark />
        </span>
      </header>
      <main
        id="main"
        style={{
          position: "relative",
          isolation: "isolate",
          display: "grid",
          minHeight: "clamp(560px, calc(100svh - 68px), 932px)",
          padding: "0 var(--gutter) var(--space-8)",
        }}
      >
        <HeroLayout
          tag={<Tag label="AI//00" />}
          headline={["Code, games,", "agents, 3D"]}
          meta={<HudMeta items={["Intro QA", "stand-in hero"]} />}
        />
      </main>
    </>
  );
}
