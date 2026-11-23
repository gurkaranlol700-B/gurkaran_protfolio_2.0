"use client";

import { useRef, useState, type KeyboardEvent } from "react";

import { Pill } from "@/components/hud";
import type { EmailParts } from "@/components/shell/email";
import { cx } from "@/lib/cx";

import { nextFocus, toggleRow, type OpenRow } from "./accordion";
import { enquiryHref } from "./enquiry";
import type { ProofChip } from "./proof";
import styles from "./services.module.css";

export type ServiceRow = {
  id: string;
  title: string;
  description: string;
  proof: readonly ProofChip[];
};

export type ServicesAccordionProps = {
  rows: readonly ServiceRow[];
  /** The contact address in two parts; joined only when "Enquire" is clicked. */
  email: EmailParts;
  /** The row that starts open (default: the first). null: all shut. */
  initialOpen?: OpenRow;
  /** Opens the mailto: link (a seam for tests). */
  onOpen?: (href: string) => void;
};

/** Follow a link the way a click on an <a> would (the footer does the same). */
function openHref(href: string) {
  const link = document.createElement("a");
  link.href = href;
  link.click();
}

/**
 * The studio's services as an accordion: one row open at a time. Each row is a
 * heading holding a real button (`aria-expanded`, `aria-controls`); the panel
 * grows from 0fr to 1fr in CSS (instant under reduced motion), so no scroll or
 * animation code runs here. Without JavaScript every panel is shown open (see
 * the <noscript> style in Services.tsx).
 */
export function ServicesAccordion({
  rows,
  email,
  initialOpen,
  onOpen = openHref,
}: ServicesAccordionProps) {
  const [open, setOpen] = useState<OpenRow>(
    initialOpen === undefined ? (rows[0]?.id ?? null) : initialOpen
  );
  const buttons = useRef(new Map<string, HTMLButtonElement>());

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, id: string) {
    const target = nextFocus(
      rows.map((r) => r.id),
      id,
      event.key
    );
    if (target === null) return;
    event.preventDefault();
    buttons.current.get(target)?.focus();
  }

  return (
    <ul className={styles.rows} data-accordion="">
      {rows.map((row, index) => {
        const isOpen = open === row.id;
        const buttonId = `service-${row.id}-button`;
        const panelId = `service-${row.id}-panel`;
        return (
          <li
            key={row.id}
            className={cx(styles.row, isOpen && styles.rowOpen)}
            data-open={isOpen ? "" : undefined}
            data-service={row.id}
          >
            <h3 className={styles.rowHeading}>
              <button
                type="button"
                id={buttonId}
                className={styles.trigger}
                aria-expanded={isOpen}
                aria-controls={panelId}
                ref={(node) => {
                  if (node) buttons.current.set(row.id, node);
                  else buttons.current.delete(row.id);
                }}
                onClick={() => setOpen((cur) => toggleRow(cur, row.id))}
                onKeyDown={(event) => onKeyDown(event, row.id)}
              >
                <span className={styles.index} aria-hidden="true">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span className={styles.name}>{row.title}</span>
                <span className={styles.icon} aria-hidden="true" />
              </button>
            </h3>
            <div
              id={panelId}
              role="region"
              aria-labelledby={buttonId}
              className={styles.panel}
              data-acc-panel=""
              data-open={isOpen ? "" : undefined}
            >
              <div className={styles.panelClip}>
                <div className={styles.panelBody}>
                  <p className={styles.description}>{row.description}</p>
                  {row.proof.length > 0 && (
                    <div className={styles.proof}>
                      <span className={styles.proofLabel}>Proof:</span>
                      <ul className={styles.chips}>
                        {row.proof.map((chip) => (
                          <li key={chip.slug}>
                            <Pill variant="outline" href={chip.href}>
                              {chip.title}
                            </Pill>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <div className={styles.enquire}>
                    <Pill
                      as="button"
                      variant="solid"
                      onClick={() => onOpen(enquiryHref(email, row.title))}
                    >
                      Enquire ↗
                    </Pill>
                  </div>
                </div>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
