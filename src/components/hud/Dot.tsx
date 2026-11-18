import type { HTMLAttributes } from "react";
import { cx } from "@/lib/cx";
import styles from "./Dot.module.css";

/** data-* attributes, typed so they can travel in an object (`dotProps`). */
type DataAttributes = { [key: `data-${string}`]: string | undefined };

export type DotProps = Omit<
  HTMLAttributes<HTMLSpanElement>,
  "children" | "className"
> &
  DataAttributes & {
    className?: string;
  };

/**
 * The coral dot: a real element (not a "." glyph) so it can be animated —
 * the intro's scan-line collapses into it. Sized in em, so it scales with
 * the type it ends; override with `--dot-size` on a parent or className.
 * Other attributes (data-*, id, ...) go on the element; it stays aria-hidden.
 */
export function Dot({ className, ...attributes }: DotProps) {
  return (
    <span
      {...attributes}
      aria-hidden="true"
      data-dot=""
      className={cx(styles.dot, className)}
    />
  );
}
