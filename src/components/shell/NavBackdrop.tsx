"use client";

import { useEffect, useState } from "react";

import styles from "./Nav.module.css";

/** Scrolled further than this and the nav gets its backdrop (px). */
export const BACKDROP_AFTER = 8;

/**
 * The nav's backdrop: a decorative fill behind the bar, shown once the page
 * has scrolled away from its very top (so the hero keeps its bare look).
 * It sits inside the <header data-scene-colors>, so it reads the same --bg the
 * nav's own colours come from: night where the nav text is paper, paper where
 * it is ink. Plain scroll listener on the window (Lenis scrolls the window
 * natively, so it needs no hook into the motion engine); it flips one boolean.
 */
export function NavBackdrop() {
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const update = () => setShown(window.scrollY > BACKDROP_AFTER);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  return (
    <span
      className={styles.backdrop}
      data-nav-backdrop=""
      data-shown={shown ? "true" : "false"}
      aria-hidden="true"
    />
  );
}
