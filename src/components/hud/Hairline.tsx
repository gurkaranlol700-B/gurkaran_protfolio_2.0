import { cx } from "@/lib/cx";
import styles from "./Hairline.module.css";

export type HairlineProps = {
  orientation?: "horizontal" | "vertical";
  className?: string;
};

/**
 * A 1px rule in --rule (ink 14% on light, paper 14% on dark). Decorative:
 * hidden from assistive tech. Horizontal fills its line; vertical stretches
 * to its flex/grid row (or set a height on it).
 */
export function Hairline({
  orientation = "horizontal",
  className,
}: HairlineProps) {
  return (
    <span
      aria-hidden="true"
      data-orientation={orientation}
      className={cx(styles.rule, styles[orientation], className)}
    />
  );
}
