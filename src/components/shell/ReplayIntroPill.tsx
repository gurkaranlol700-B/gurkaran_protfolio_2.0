"use client";

import { Pill } from "@/components/hud";
import { INTRO_REPLAY } from "@/components/motion/engine";
import { useMotionAllowed } from "@/components/motion/use-motion-allowed";
import { cx } from "@/lib/cx";

import styles from "./Footer.module.css";

/** The intro plays once per session; it records that under this key. */
export const INTRO_SEEN_KEY = "intro-seen";

/** Forget that the intro was seen, and ask it to play again (the intro listens). */
export function replayIntro(): void {
  try {
    window.sessionStorage.removeItem(INTRO_SEEN_KEY);
  } catch {
    // storage blocked (private mode, sandbox): the event still replays it
  }
  window.dispatchEvent(new Event(INTRO_REPLAY));
}

/**
 * REPLAY INTRO. The intro never plays under reduced motion or ?qa=freeze, and
 * this needs JavaScript, so until the client knows motion is allowed the
 * pill holds its place invisibly (no layout shift when it appears) and is
 * out of the tab order and the accessibility tree.
 */
export function ReplayIntroPill() {
  const allowed = useMotionAllowed();
  return (
    <Pill
      as="button"
      variant="outline"
      className={cx(!allowed && styles.held)}
      disabled={!allowed}
      onClick={replayIntro}
    >
      Replay intro
    </Pill>
  );
}
