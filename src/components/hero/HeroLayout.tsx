import type { ReactNode } from "react";
import { Dot } from "@/components/hud";
import { cx } from "@/lib/cx";
import styles from "./hero-layout.module.css";

export type HeroLayoutProps = {
  /** HUD row above the headline, e.g. a Tag and an active Pill. */
  tag?: ReactNode;
  /**
   * The two headline lines. Line 2 sinks into the scene (the reel's fade)
   * behind the figure and ends in the coral dot.
   */
  headline: readonly [ReactNode, ReactNode];
  /** The headline element. Default "h1" (the page's one h1); mock-ups use "p". */
  headlineAs?: "h1" | "h2" | "p";
  /** The robot (a StageShell, or a poster), standing over the lower half of line 2. */
  figure?: ReactNode;
  /** A short hint on the figure's left, e.g. "Drag to inspect". Hidden below 768px. */
  callout?: ReactNode;
  /** The meta line on the floor, e.g. <HudMeta>. The floor fade sits behind it. */
  meta?: ReactNode;
  className?: string;
};

/**
 * Element Timing (`elementtiming`): the browser reports when the headline's
 * first line is painted, whatever else wins the largest-contentful-paint
 * race. Text is timed on the block that holds it, so it sits on the line
 * (a block), not the h1. React has no type for the attribute: the spread.
 */
const HEADLINE_TIMING = { elementtiming: "hero-headline" } as Record<
  string,
  string
>;

/**
 * The hero's layout, shared by the home page and the /specimen mock-ups: the
 * HUD row, the two-line headline, the figure overlapping line 2 with its
 * callout, and the meta line on a floor that fades the figure out.
 *
 * It fills its container (a grid: centre, then the floor). The container owns
 * the size, the side gutters (--gutter) and a bottom padding of --space-8; set
 * --hero-bleed-x / --hero-bleed-bottom on it if those differ, so the floor
 * fade still reaches its edges. Give the container `isolation: isolate`.
 */
export function HeroLayout({
  tag,
  headline,
  headlineAs: Headline = "h1",
  figure,
  callout,
  meta,
  className,
}: HeroLayoutProps) {
  return (
    <div className={cx(styles.hero, className)} data-hero="">
      <div className={styles.center}>
        {tag ? <div className={styles.tag}>{tag}</div> : null}

        <div className={styles.headlineWrap}>
          <Headline className={styles.headline}>
            <span className={styles.line} {...HEADLINE_TIMING}>
              {headline[0]}
            </span>{" "}
            <span className={styles.line}>
              <span className={styles.lastLine}>{headline[1]}</span>
              <Dot className={styles.headlineDot} />
            </span>
          </Headline>

          {figure ? (
            <div className={styles.figure} data-hero-figure="">
              {figure}
              {callout ? (
                <span className={styles.callout} data-hero-callout="">
                  <span className={styles.calloutRule} />
                  {callout}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      {meta ? (
        <div className={styles.floor} data-hero-meta="">
          {meta}
        </div>
      ) : null}
    </div>
  );
}
