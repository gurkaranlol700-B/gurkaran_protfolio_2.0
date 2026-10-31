import { Dot } from "@/components/hud";
import styles from "./Wordmark.module.css";

/** Nav wordmark sample: GURKARAN + the coral dot the intro lands on. */
export function Wordmark() {
  return (
    <span className={styles.wordmark}>
      Gurkaran
      <Dot className={styles.dot} />
    </span>
  );
}
