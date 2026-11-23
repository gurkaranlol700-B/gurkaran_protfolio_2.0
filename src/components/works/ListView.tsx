import { cx } from "@/lib/cx";

import { ProjectCard } from "./ProjectCard";
import type { ProjectCardData } from "./ProjectCard.data";
import styles from "./ListView.module.css";

export type ListViewProps = {
  cards: readonly ProjectCardData[];
  /** The list's accessible name, e.g. "All projects". */
  label: string;
  className?: string;
};

/**
 * The archive as a server-rendered list: one row per project, newest first
 * (the order it is given). It is the accessible, crawlable baseline; the
 * Phase 4 drum is layered on top of it.
 */
export function ListView({ cards, label, className }: ListViewProps) {
  if (cards.length === 0) {
    return <p className={styles.empty}>Nothing here yet.</p>;
  }
  return (
    <ol className={cx(styles.list, className)} aria-label={label}>
      {cards.map((card) => (
        <li key={card.slug} className={styles.item}>
          <ProjectCard card={card} />
        </li>
      ))}
    </ol>
  );
}
