import { AboutSection } from "@/components/about/AboutSection";
import { ShippedTicker } from "@/components/feed/ShippedTicker";
import { Hero } from "@/components/hero/Hero";
import { RibbonSection } from "@/components/ribbon/RibbonSection";
import { Services } from "@/components/services/Services";
import { Footer } from "@/components/shell/Footer";
import { Nav } from "@/components/shell/Nav";
import { PanelSlide } from "@/components/shell/PanelSlide";
import { SceneRail } from "@/components/shell/SceneRail";
import { SmoothScroll } from "@/components/shell/SmoothScroll";
import { sceneOf } from "@/components/shell/scenes";
import { Timeline } from "@/components/timeline/Timeline";
import { WorksScene } from "@/components/works/WorksScene";

import styles from "./page.module.css";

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

        {/* #work (light): the selected-work ribbon, Task 15. */}
        <RibbonSection />

        <WorksScene />
        <Services />
        <ShippedTicker />
      </main>
      <Footer />
      <SceneRail />
    </SmoothScroll>
  );
}
