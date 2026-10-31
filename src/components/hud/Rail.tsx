"use client";

import { useRef, type KeyboardEvent } from "react";
import { cx } from "@/lib/cx";
import styles from "./Rail.module.css";

export type RailItem = { id: string; label: string };

export type RailProps = {
  items: readonly RailItem[];
  activeIndex: number;
  onSelect?: (index: number) => void;
  /** Accessible name of the group. */
  label?: string;
  className?: string;
};

/** Active index + 1, zero-padded to two digits: 2 -> "03". */
function formatRailCounter(activeIndex: number): string {
  return String(Math.max(0, activeIndex) + 1).padStart(2, "0");
}

/**
 * Station 4's vertical dot rail with a two-digit counter. One button per
 * scene; the active one is coral and carries aria-current="step". Arrow keys,
 * Home and End move focus along the rail; Enter/Space select. Hidden below
 * 768px (a thin progress bar replaces it on phones).
 */
export function Rail({
  items,
  activeIndex,
  onSelect,
  label = "Sections",
  className,
}: RailProps) {
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);

  function focusAt(index: number) {
    const count = items.length;
    if (count === 0) return;
    buttons.current[(index + count) % count]?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    switch (event.key) {
      case "ArrowDown":
      case "ArrowRight":
        event.preventDefault();
        focusAt(index + 1);
        break;
      case "ArrowUp":
      case "ArrowLeft":
        event.preventDefault();
        focusAt(index - 1);
        break;
      case "Home":
        event.preventDefault();
        focusAt(0);
        break;
      case "End":
        event.preventDefault();
        focusAt(items.length - 1);
        break;
    }
  }

  return (
    <div
      className={cx(styles.rail, className)}
      role="group"
      aria-label={label}
      data-rail=""
    >
      <span className={styles.counter} aria-hidden="true" data-rail-counter="">
        {formatRailCounter(activeIndex)}
      </span>
      <ol className={styles.list}>
        {items.map((item, i) => {
          const active = i === activeIndex;
          return (
            <li key={item.id} className={styles.item}>
              <button
                ref={(el) => {
                  buttons.current[i] = el;
                }}
                type="button"
                className={cx(styles.button, active && styles.active)}
                aria-label={item.label}
                aria-current={active ? "step" : undefined}
                onClick={() => onSelect?.(i)}
                onKeyDown={(event) => onKeyDown(event, i)}
              />
            </li>
          );
        })}
      </ol>
    </div>
  );
}
