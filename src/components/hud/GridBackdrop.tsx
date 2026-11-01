import type { CSSProperties } from "react";
import { cx } from "@/lib/cx";
import styles from "./GridBackdrop.module.css";

export type GridBackdropProps = {
  /** Cell size in px (default 64). */
  cell?: number;
  /** Fade the grid out towards its edges (default true). */
  fade?: boolean;
  className?: string;
};

/**
 * Station 4's faint hairline grid (8% ink / 8% paper), drawn with CSS
 * backgrounds. Fills its positioned parent; purely decorative.
 */
export function GridBackdrop({
  cell = 64,
  fade = true,
  className,
}: GridBackdropProps) {
  return (
    <div
      aria-hidden="true"
      className={cx(styles.grid, fade && styles.fade, className)}
      style={{ "--cell": `${cell}px` } as CSSProperties}
    />
  );
}
