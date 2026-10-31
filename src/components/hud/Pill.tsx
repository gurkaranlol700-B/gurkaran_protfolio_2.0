import type { ReactNode } from "react";
import { cx } from "@/lib/cx";
import styles from "./Pill.module.css";

export type PillVariant = "active" | "outline" | "solid";

export type PillProps = {
  children: ReactNode;
  variant: PillVariant;
  /** When set the pill is a link (with a 44px hit area); otherwise a span. */
  href?: string;
  className?: string;
};

/**
 * Small mono capsule. `active` carries the coral state dot; `solid` is the
 * inverted (filled) capsule; `outline` is the quiet default.
 */
export function Pill({ children, variant, href, className }: PillProps) {
  const classes = cx(
    styles.pill,
    styles[variant],
    href && styles.link,
    className
  );
  const content = (
    <>
      {variant === "active" && (
        <span className={styles.dot} aria-hidden="true" data-pill-dot="" />
      )}
      <span className={styles.label}>{children}</span>
    </>
  );

  if (href) {
    return (
      <a className={classes} href={href}>
        {content}
      </a>
    );
  }

  return <span className={classes}>{content}</span>;
}
