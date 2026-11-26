import { AboutSection } from "@/components/about/AboutSection";
import { ShippedTicker } from "@/components/feed/ShippedTicker";
import { Hero } from "@/components/hero/Hero";
import { Services } from "@/components/services/Services";
import { Footer } from "@/components/shell/Footer";
import { Nav } from "@/components/shell/Nav";
import { PanelSlide } from "@/components/shell/PanelSlide";
import { SceneRail } from "@/components/shell/SceneRail";
import { SmoothScroll } from "@/components/shell/SmoothScroll";
import { sceneOf, slidesOver } from "@/components/shell/scenes";
import { Timeline } from "@/components/timeline/Timeline";
import { WorksScene } from "@/components/works/WorksScene";

import styles from "./page.module.css";

/** The scenes still to come, as honest placeholders (all land in Phase 4). */
const PLACEHOLDERS = [
  { id: "work", title: "Selected work", phase: 4 },
] as const;

export default function Home() {
  return (
    <SmoothScroll>
      <Nav />
      <main id="main" tabIndex={-1} className={styles.main}>
        {/* The hero (copy from content/site.ts): it sizes itself to the
            first screen, under the floating nav and over the next panel's
            rounded top. Its h1 paints first, at full opacity. */}
        <PanelSlide id="top" scene={sceneOf("top")} data-slot="hero">
          <Hero />
        </PanelSlide>

        {/* #about (dark): the growing card, Task 13. */}
        <AboutSection />

        {/* #timeline (dark): where I've been, Task 14. */}
        <Timeline />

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

        <WorksScene />
        <Services />
        <ShippedTicker />
      </main>
      <Footer />
      <SceneRail />
    </SmoothScroll>
  );
}
