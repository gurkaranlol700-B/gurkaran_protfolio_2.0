"use client";

import { useEffect, useId, useRef, useState, type MouseEvent } from "react";

import { Pill, Wordmark } from "@/components/hud";
import { startScroll, stopScroll } from "@/components/motion/engine";

import { githubLabel } from "./GitHubMark";
import styles from "./MenuSheet.module.css";

export type MenuLink = { href: string; label: string };
export type MenuProfile = { handle: string; url: string };

export type MenuSheetProps = {
  links: readonly MenuLink[];
  github: readonly MenuProfile[];
};

/** At this width the nav shows its links inline, so the sheet goes away. */
const WIDE_QUERY = "(min-width: 768px)";

/**
 * Phones (<768px): a mono MENU pill that opens the links in a native modal
 * <dialog> sheet. The dialog traps focus and closes on Esc by itself; a tap
 * on the backdrop, CLOSE, or any link closes it too. Page scrolling is held
 * while it is open.
 */
export function MenuSheet({ links, github }: MenuSheetProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const id = useId();
  const titleId = `${id}-title`;

  function show() {
    const sheet = dialog.current;
    if (!sheet || sheet.open) return;
    sheet.showModal();
    setOpen(true);
    stopScroll("menu");
  }

  // Every way out (Esc, CLOSE, a link, the backdrop) ends here. Idempotent.
  function release() {
    setOpen(false);
    startScroll("menu");
  }

  // The dialog's own "close" event is queued (async), but a link's scroll
  // runs in this same click: release the scroll lock now, not then.
  function close() {
    dialog.current?.close();
    release();
  }

  function onClick(event: MouseEvent<HTMLDialogElement>) {
    // The sheet's content fills an inner box: a click on the dialog itself
    // is a click on the backdrop.
    if (event.target === event.currentTarget) close();
    // A link closes the sheet first; the in-page link handler then scrolls.
    else if (event.target instanceof Element && event.target.closest("a[href]"))
      close();
  }

  // Widening past the phone layout leaves no MENU pill to come back to.
  useEffect(() => {
    if (!open || typeof window.matchMedia !== "function") return;
    const wide = window.matchMedia(WIDE_QUERY);
    const onChange = () => {
      if (wide.matches) dialog.current?.close();
    };
    wide.addEventListener("change", onChange);
    return () => wide.removeEventListener("change", onChange);
  }, [open]);

  // Unmounting with the sheet open must not leave the page locked.
  useEffect(() => () => startScroll("menu"), []);

  return (
    <>
      <Pill
        as="button"
        variant="outline"
        className={styles.trigger}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={id}
        onClick={show}
      >
        Menu
      </Pill>

      <dialog
        ref={dialog}
        id={id}
        className={styles.sheet}
        data-scene="dark"
        data-lenis-prevent=""
        aria-labelledby={titleId}
        onClose={release}
        onClick={onClick}
      >
        <div className={styles.inner}>
          <div className={styles.top}>
            <Wordmark />
            <span id={titleId} className="sr-only">
              Menu
            </span>
            <Pill as="button" variant="outline" onClick={close}>
              Close
            </Pill>
          </div>

          <nav aria-label="Sections">
            <ol className={styles.links}>
              {links.map((link, i) => (
                <li key={link.href}>
                  <a className={styles.link} href={link.href}>
                    <span className={styles.index} aria-hidden="true">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    {link.label}
                  </a>
                </li>
              ))}
            </ol>
          </nav>

          <ul className={styles.profiles}>
            {github.map((profile) => (
              <li key={profile.url}>
                <Pill
                  variant="outline"
                  href={profile.url}
                  aria-label={githubLabel(profile.handle)}
                >
                  {`GitHub · ${profile.handle}`}
                </Pill>
              </li>
            ))}
          </ul>
        </div>
      </dialog>
    </>
  );
}
