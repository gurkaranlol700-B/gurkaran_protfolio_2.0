import { ShippedTicker } from "@/components/feed/ShippedTicker";
import { HeroLayout } from "@/components/hero/HeroLayout";
import { Services } from "@/components/services/Services";
import { Footer } from "@/components/shell/Footer";
import { Nav } from "@/components/shell/Nav";
import { PanelSlide } from "@/components/shell/PanelSlide";
import { SceneRail } from "@/components/shell/SceneRail";
import { SmoothScroll } from "@/components/shell/SmoothScroll";
import { sceneOf, slidesOver } from "@/components/shell/scenes";

import styles from "./page.module.css";

/**
 * Temporary hero copy (owner's option B, 2026-11-01). Task 7 moves it into
 * content/site.ts (`hero.line1` / `hero.line2`) and replaces the hero slot.
 */
const HERO_LINES = ["Code, games,", "agents, 3D"] as const;

/** The scenes still to come, as honest placeholders (all land in Phase 4). */
const PLACEHOLDERS = [
  { id: "about", title: "About", phase: 4 },
  { id: "timeline", title: "Where I’ve been", phase: 4 },
  { id: "work", title: "Selected work", phase: 4 },
  { id: "works", title: "Works ’26", phase: 4 },
] as const;

export default function Home() {
  return (
    <SmoothScroll>
      <Nav />
      <main id="main" tabIndex={-1} className={styles.main}>
        {/* The hero slot: Task 7 replaces its contents. The h1 is the LCP. */}
        <PanelSlide
          id="top"
          scene={sceneOf("top")}
          data-slot="hero"
          className={styles.hero}
        >
          <HeroLayout headline={HERO_LINES} />
        </PanelSlide>

        {PLACEHOLDERS.map(({ id, title, phase }) => (
          <PanelSlide
            key={id}
            id={id}
            scene={sceneOf(id)}
            slide={slidesOver(id)}
            className={styles.scene}
            aria-labelledby={`${id}-title`}
          >
            <h2 id={`${id}-title`} className={styles.title}>
              {title}
            </h2>
            <p className={styles.coming}>{`Coming in phase ${phase}`}</p>
          </PanelSlide>
        ))}

        <Services />
        <ShippedTicker />
      </main>
      <Footer />
      <SceneRail />
    </SmoothScroll>
  );
}
