import { cx } from "@/lib/cx";
import { Dot } from "./Dot";
import styles from "./Wordmark.module.css";

export type WordmarkProps = {
  className?: string;
};

/**
 * The nav wordmark: GURKARAN + the coral dot the intro lands on. Text only
 * (wrap it in a link where it navigates); the dot is decorative.
 */
export function Wordmark({ className }: WordmarkProps) {
  return (
    <span className={cx(styles.wordmark, className)} data-wordmark="">
      Gurkaran
      <Dot className={styles.dot} />
    </span>
  );
}
