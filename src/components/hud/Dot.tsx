import { cx } from "@/lib/cx";
import styles from "./Dot.module.css";

export type DotProps = {
  className?: string;
};

/**
 * The coral dot: a real element (not a "." glyph) so it can be animated —
 * the intro's scan-line collapses into it. Sized in em, so it scales with
 * the type it ends; override with `--dot-size` on a parent or className.
 */
export function Dot({ className }: DotProps) {
  return (
    <span
      aria-hidden="true"
      data-dot=""
      className={cx(styles.dot, className)}
    />
  );
}
