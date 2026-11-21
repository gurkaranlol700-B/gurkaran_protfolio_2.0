"use client";

import { Rail } from "@/components/hud/Rail";
import { scrollToId } from "@/components/motion/engine";

import { usePanelAt, viewportCentre } from "./panel-spy";
import { RAIL_ITEMS, railIndexFor } from "./scenes";
import styles from "./SceneRail.module.css";

function select(index: number) {
  const item = RAIL_ITEMS[index];
  if (item) scrollToId(item.id);
}

/**
 * The home page's progress rail: one dot per scene, fixed on the right edge.
 * The active dot is the scene under the viewport centre (a scroll-spy on an
 * IntersectionObserver), and the rail takes that scene's colours (paper dots
 * on night). A dot scrolls to its scene. Hidden below 768px (Rail's own CSS).
 */
export function SceneRail() {
  const hit = usePanelAt(viewportCentre);
  const index = railIndexFor(hit?.id);

  return (
    <div
      className={styles.rail}
      data-scene-colors={hit?.scene ?? "light"}
      data-scene-rail=""
    >
      <Rail
        items={RAIL_ITEMS}
        activeIndex={Math.max(0, index)}
        onSelect={select}
        label="Sections"
      />
    </div>
  );
}
