import { cx } from "@/lib/cx";
import styles from "./Tag.module.css";

export type TagProps = {
  /** Already formatted, e.g. "AI//01". The "//" is drawn quieter. */
  label: string;
  className?: string;
};

/** Mono index tag in the Station 4 voice: `AI//01`. */
export function Tag({ label, className }: TagProps) {
  const parts = label.split("//");

  return (
    <span className={cx(styles.tag, className)}>
      {parts.map((part, i) => (
        <span key={i}>
          {i > 0 && <span className={styles.slash}>{"//"}</span>}
          {part}
        </span>
      ))}
    </span>
  );
}
