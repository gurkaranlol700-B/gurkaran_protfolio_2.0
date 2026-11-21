import type { HTMLAttributes, ReactNode } from "react";

import { cx } from "@/lib/cx";

import type { SceneTone } from "./scenes";
import styles from "./PanelSlide.module.css";

export type PanelSlideProps = Omit<
  HTMLAttributes<HTMLElement>,
  "children" | "id"
> & {
  as?: "section" | "footer";
  id: string;
  scene: SceneTone;
  /**
   * This panel begins a new scene tone: it rounds its top corners and
   * overlaps the one before, so light and dark read as stacked panels.
   */
  slide?: boolean;
  children: ReactNode;
};

/**
 * A scene panel: a section (or the footer) that paints its scene
 * (`data-scene`) and is found by the nav and rail (`data-panel`). CSS only:
 * the scrubbed slide-over arrives in Phase 4 and animates this same box.
 * Other attributes (aria-*, data-*) go on the element.
 */
export function PanelSlide({
  as: Tag = "section",
  id,
  scene,
  slide = false,
  className,
  children,
  ...attributes
}: PanelSlideProps) {
  return (
    <Tag
      {...attributes}
      id={id}
      data-scene={scene}
      data-panel=""
      data-panel-slide={slide ? "" : undefined}
      className={cx(styles.panel, slide && styles.slide, className)}
    >
      {children}
    </Tag>
  );
}
