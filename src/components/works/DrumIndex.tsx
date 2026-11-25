"use client";

import { useLayoutEffect, useRef } from "react";

import { Tag } from "@/components/hud";
import { cx } from "@/lib/cx";

import type { ProjectCardData } from "./ProjectCard.data";
import styles from "./drum.module.css";

export type DrumIndexProps = {
  cards: readonly ProjectCardData[];
  /** The card at the front of the drum; -1 for none (the home ring). */
  active: number;
  onSelect(index: number): void;
  label: string;
  className?: string;
};

/**
 * The index list beside the drum (`AI//01 Voice Typer` ...). The active
 * row carries aria-current and an underline that slides from row to row;
 * each row is a button that turns the drum to its card.
 */
export function DrumIndex({
  cards,
  active,
  onSelect,
  label,
  className,
}: DrumIndexProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLSpanElement>(null);

  // the sliding underline: measured under the active row's label
  useLayoutEffect(() => {
    const root = rootRef.current;
    const bar = barRef.current;
    if (!root || !bar) return;
    const place = () => {
      const label = root.querySelector<HTMLElement>(
        `[data-index-row="${active}"] [data-index-label]`
      );
      if (!label) {
        bar.style.opacity = "0";
        return;
      }
      const box = label.getBoundingClientRect();
      const origin = root.getBoundingClientRect();
      bar.style.opacity = "1";
      bar.style.width = `${box.width}px`;
      bar.style.transform = `translate(${box.left - origin.left}px, ${box.bottom - origin.top + 2}px)`;
    };
    place();
    // fonts arriving or the column resizing move the label
    const observer =
      typeof ResizeObserver === "function" ? new ResizeObserver(place) : null;
    observer?.observe(root);
    return () => observer?.disconnect();
  }, [active]);

  return (
    <div ref={rootRef} className={cx(styles.index, className)}>
      <ol className={styles.indexList} aria-label={label}>
        {cards.map((card, index) => (
          <li key={card.slug} data-index-row={index}>
            <button
              type="button"
              className={styles.indexButton}
              aria-current={index === active ? "true" : undefined}
              onClick={() => onSelect(index)}
            >
              <span className={styles.indexTag}>
                <Tag label={card.tag} />
              </span>
              <span className={styles.indexLabel} data-index-label="">
                {card.title}
              </span>
            </button>
          </li>
        ))}
      </ol>
      <span ref={barRef} className={styles.indexBar} aria-hidden="true" />
    </div>
  );
}
