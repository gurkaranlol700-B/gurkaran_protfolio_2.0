import { Fragment } from "react";
import { cx } from "@/lib/cx";
import styles from "./HudMeta.module.css";

export type HudMetaProps = {
  /** Lines break between items first; a too-long item wraps inside. */
  items: readonly string[];
  className?: string;
};

/**
 * A mono meta line, e.g. class · school · place. Each separator travels with
 * the item after it, so a wrapped line starts with "·" instead of one
 * dangling at the end of the line above.
 */
export function HudMeta({ items, className }: HudMetaProps) {
  return (
    <p className={cx(styles.meta, className)}>
      {items.map((item, i) => (
        <Fragment key={`${i}-${item}`}>
          {i > 0 && " "}
          <span className={styles.item} data-meta-item="">
            {i > 0 && (
              <span className={styles.sep} aria-hidden="true">
                {"· "}
              </span>
            )}
            {item}
          </span>
        </Fragment>
      ))}
    </p>
  );
}
