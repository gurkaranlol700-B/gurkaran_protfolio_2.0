import { Fragment } from "react";
import { cx } from "@/lib/cx";
import styles from "./HudMeta.module.css";

export type HudMetaProps = {
  /** Lines break between items first; a too-long item wraps inside. */
  items: readonly string[];
  className?: string;
};

/** A mono meta line, e.g. class · school · place. */
export function HudMeta({ items, className }: HudMetaProps) {
  return (
    <p className={cx(styles.meta, className)}>
      {items.map((item, i) => (
        <Fragment key={`${i}-${item}`}>
          {i > 0 && " "}
          <span className={styles.item}>
            {item}
            {i < items.length - 1 && (
              <span className={styles.sep} aria-hidden="true">
                {" ·"}
              </span>
            )}
          </span>
        </Fragment>
      ))}
    </p>
  );
}
