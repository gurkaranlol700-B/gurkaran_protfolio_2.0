import { cx } from "@/lib/cx";
import { Dot, type DotProps } from "./Dot";
import styles from "./Wordmark.module.css";

export type WordmarkProps = {
  className?: string;
  /** Attributes for the dot, e.g. the nav's `data-logo-dot` (the intro's landing target). */
  dotProps?: Omit<DotProps, "className">;
};

/**
 * The nav wordmark: GURKARAN + the coral dot the intro lands on. Text only
 * (wrap it in a link where it navigates); the dot is decorative.
 */
export function Wordmark({ className, dotProps }: WordmarkProps) {
  return (
    <span className={cx(styles.wordmark, className)} data-wordmark="">
      Gurkaran
      <Dot {...dotProps} className={styles.dot} />
    </span>
  );
}
