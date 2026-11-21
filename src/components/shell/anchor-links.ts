"use client";

// In-page links (`#about`, `/#work`, the skip link) go through the motion
// engine, so they glide with Lenis, jump instantly under reduced motion, and
// move keyboard focus to the target the way a native fragment jump does.
// Without JavaScript they are ordinary anchors and still work.

import { scrollToId } from "@/components/motion/engine";

/**
 * The target id when `href` points into the current document (same origin
 * and path, no other query), else null. `href` is resolved against `current`.
 */
export function sameDocumentHash(href: string, current: string): string | null {
  let url: URL;
  let here: URL;
  try {
    here = new URL(current);
    url = new URL(href, here);
  } catch {
    return null;
  }
  if (url.origin !== here.origin || url.pathname !== here.pathname) return null;
  // "/#about" from "/?qa=freeze" is still this page: keep the visitor's query.
  if (url.search !== "" && url.search !== here.search) return null;
  if (url.hash.length <= 1) return null;
  try {
    return decodeURIComponent(url.hash.slice(1));
  } catch {
    return null;
  }
}

const FOCUSABLE = "a[href], button, input, select, textarea, [tabindex]";

/**
 * Move focus to a link's target without scrolling (the engine scrolls). A
 * section is made programmatically focusable (tabindex -1) first.
 */
export function focusTarget(element: HTMLElement): void {
  if (!element.matches(FOCUSABLE)) element.setAttribute("tabindex", "-1");
  element.focus({ preventScroll: true });
}

function onClick(event: MouseEvent) {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  ) {
    return;
  }
  const anchor =
    event.target instanceof Element ? event.target.closest("a[href]") : null;
  if (!(anchor instanceof HTMLAnchorElement)) return;
  if (
    (anchor.target && anchor.target !== "_self") ||
    anchor.hasAttribute("download")
  )
    return;
  const id = sameDocumentHash(anchor.href, window.location.href);
  const target = id ? document.getElementById(id) : null;
  if (!id || !target) return;

  event.preventDefault();
  scrollToId(id);
  // Replace rather than push: Next's router owns the history entries.
  const { pathname, search } = window.location;
  window.history.replaceState(
    window.history.state,
    "",
    `${pathname}${search}#${id}`
  );
  focusTarget(target);
}

/**
 * Route same-page anchor clicks through the engine. Listens on window in the
 * bubble phase, after React's own handlers (a menu closes itself first); a
 * handler that called preventDefault keeps the click. Returns the teardown.
 */
export function installAnchorLinks(): () => void {
  window.addEventListener("click", onClick);
  return () => window.removeEventListener("click", onClick);
}
