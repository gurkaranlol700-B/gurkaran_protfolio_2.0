"use client";

import { useState } from "react";

import { Pill } from "@/components/hud";

import { joinEmail, mailtoHref, type EmailParts } from "./email";
import styles from "./Footer.module.css";

/**
 * Follow a link the way a click on an <a> would (e2e stubs anchor clicks).
 * Shared with the Studio scene's "Enquire" button.
 */
export function openHref(href: string) {
  const link = document.createElement("a");
  link.href = href;
  link.click();
}

export type EmailPillProps = EmailParts & {
  /** Opens the mailto: link (a seam for tests). */
  onOpen?: (href: string) => void;
};

/**
 * The primary contact action. The address arrives in two parts and is only
 * joined on click: it opens the visitor's mail app, and the address is shown
 * beside the pill (selectable) for anyone whose browser has no mail app set.
 */
export function EmailPill({ user, domain, onOpen = openHref }: EmailPillProps) {
  const [address, setAddress] = useState<string | null>(null);

  function onClick() {
    const parts = { user, domain };
    setAddress(joinEmail(parts));
    onOpen(mailtoHref(parts));
  }

  return (
    <span className={styles.email}>
      <Pill as="button" variant="solid" onClick={onClick}>
        Email
      </Pill>
      <output className={styles.address} aria-live="polite">
        {address}
      </output>
    </span>
  );
}
