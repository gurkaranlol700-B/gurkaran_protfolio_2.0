"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Dot, Pill } from "@/components/hud";
import { formatTag } from "@/lib/codes";
import { cx } from "@/lib/cx";
import { TALL_MEDIA, TALL_SIZES, WIDE_SIZES, toSrcset } from "./constants";
import { mountIntro, type IntroController } from "./controller";
import { WORDMARK, glyphStack } from "./scramble";
import { INTRO_SHOTS } from "./shots.generated";
import { starfield } from "./stars";
import type { IntroShot } from "./types";
import styles from "./intro.module.css";

type Vars = CSSProperties & Record<`--${string}`, string | number>;

const STARS = starfield();

export type IntroProps = {
  /** Public + no-link projects (never hidden ones), from the content layer. */
  projectCount: number;
};

/**
 * The cinematic "trailer" intro: boot readout, a coral singularity that
 * bursts into a five-shot full-bleed work reel, the GURKARAN lockup, then
 * two night doors open on the already-painted hero and the coral dot flies
 * to the nav logo.
 *
 * Rendered on every page but shown only while `html[data-intro="play"]`,
 * which the inline head script sets before the first paint (home, first
 * visit of the session, motion allowed). The sequence is pure CSS and
 * dismisses itself without JavaScript; controller.ts adds skip, replay,
 * the window events and the dot's flight.
 */
export function Intro({ projectCount }: IntroProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const controller = useRef<IntroController | null>(null);
  const [live, setLive] = useState("");

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const c = mountIntro(root, { onLive: setLive });
    controller.current = c;
    return () => {
      c.destroy();
      controller.current = null;
    };
  }, []);

  const loading = `Loading ${projectCount} ${projectCount === 1 ? "project" : "projects"}`;
  const reel = `Reel ${String(INTRO_SHOTS.length).padStart(2, "0")}`;

  return (
    <>
      <div
        ref={rootRef}
        className={styles.root}
        data-intro=""
        data-intro-root=""
        data-scene-colors="dark"
      >
        <div className={styles.stage} aria-hidden="true" data-intro-stage="">
          {/* the night: two doors, each with its half of the stars and the word */}
          {(["left", "right"] as const).map((side) => (
            <div
              key={side}
              className={cx(
                styles.door,
                side === "left" ? styles.doorL : styles.doorR
              )}
              data-intro-door={side}
            >
              <div className={styles.pane}>
                <div className={styles.starfield}>
                  <div className={styles.stars}>
                    {([0, 1, 2] as const).map((layer) => (
                      <div key={layer} className={styles.starGroup}>
                        {STARS.filter((star) => star.layer === layer).map(
                          (star, i) => (
                            <i
                              key={i}
                              className={styles.star}
                              style={{
                                left: `${star.x}%`,
                                top: `${star.y}%`,
                                width: star.size,
                                height: star.size,
                                opacity: star.opacity,
                              }}
                            />
                          )
                        )}
                      </div>
                    ))}
                  </div>
                </div>
                <div className={styles.doorWord}>
                  <div className={styles.settle}>
                    <Word plain />
                  </div>
                </div>
              </div>
            </div>
          ))}

          <div className={styles.singularity}>
            <i className={styles.ringOuter} />
            <i className={styles.ringCoral} />
            <i className={styles.core} />
          </div>

          <div className={styles.reel}>
            {INTRO_SHOTS.map((shot, i) => (
              <Shot key={shot.n} shot={shot} index={i} />
            ))}
          </div>

          <div className={styles.flash} />

          <div className={styles.lockWord}>
            <div className={styles.settle}>
              <Word />
              <span className={styles.scanWrap}>
                <span className={styles.scan} />
              </span>
              <span className={styles.dotFlight} data-intro-dot="">
                <span className={styles.dotPop}>
                  <Dot className={styles.lockDot} />
                </span>
              </span>
            </div>
            <p className={styles.sigil}>
              <span className={styles.type} style={{ "--n": 4 } as Vars}>
                Code
              </span>
              <i className={styles.bar} />
              <i className={cx(styles.bar, styles.barCoral)} />
            </p>
          </div>

          <div className={styles.hud}>
            <span className={styles.frame} />
            <span className={cx(styles.corner, styles.cTL)} />
            <span className={cx(styles.corner, styles.cTR)} />
            <span className={cx(styles.corner, styles.cBL)} />
            <span className={cx(styles.corner, styles.cBR)} />
            <p className={styles.tl}>
              <Typed text="Gurkaran_os" delay={60} strong />
              <Typed text="Portfolio" delay={150} />
              <Typed text="Build 2026" delay={230} muted />
            </p>
            <p className={styles.tr}>
              <span className={styles.tc} />
            </p>
            <p className={styles.bl}>
              <Typed text={loading} delay={200} />
              <span className={styles.rule} />
              <Typed text={reel} delay={420} muted />
            </p>
          </div>

          <div className={styles.sweep} />
          <div className={styles.vignette} />
          <div className={styles.scanlines} />
          <div className={styles.grain} />
        </div>

        <Pill
          as="button"
          variant="outline"
          className={styles.skip}
          aria-label="Skip intro"
          onClick={() => controller.current?.skip()}
        >
          Skip
        </Pill>
      </div>
      <p className="sr-only" role="status">
        {live}
      </p>
    </>
  );
}

/** A mono HUD line that types itself on (CSS steps over its characters). */
function Typed({
  text,
  delay,
  strong,
  muted,
}: {
  text: string;
  delay: number;
  strong?: boolean;
  muted?: boolean;
}) {
  return (
    <span
      className={cx(
        styles.type,
        strong && styles.strong,
        muted && styles.muted
      )}
      style={{ "--n": text.length, "--d": `${delay}ms` } as Vars}
    >
      {text}
    </span>
  );
}

/**
 * GURKARAN as fixed letter cells. The lockup's copy scrambles (a pre-baked
 * glyph stack per letter, stepped by CSS); the doors' copies (`plain`) show
 * the letters only, in exactly the same boxes, so the hand-over is seamless.
 */
function Word({ plain = false }: { plain?: boolean }) {
  return (
    <span className={cx(styles.word, plain && styles.plain)}>
      {WORDMARK.split("").map((letter, j) => {
        const stack = glyphStack(letter, j);
        return (
          <span
            key={j}
            className={styles.cell}
            style={{ "--j": j, "--k": stack.length - 1 } as Vars}
          >
            <span className={styles.final}>{letter}</span>
            {plain ? null : (
              <span className={styles.rise}>
                <span className={styles.stack}>{stack.join("\n")}</span>
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
}

/** One full-bleed shot: 9:16 on portrait screens, 16:9 elsewhere. */
function Shot({ shot, index }: { shot: IntroShot; index: number }) {
  const fallback = shot.wide.webp[shot.wide.webp.length - 1];
  const first = index === 0;
  const tag = formatTag(shot.code, shot.n);
  return (
    <figure className={styles.shot} style={{ "--i": index } as Vars}>
      <picture>
        <source
          media={TALL_MEDIA}
          type="image/avif"
          srcSet={toSrcset(shot.tall.avif)}
          sizes={TALL_SIZES}
        />
        <source
          media={TALL_MEDIA}
          type="image/webp"
          srcSet={toSrcset(shot.tall.webp)}
          sizes={TALL_SIZES}
        />
        <source
          type="image/avif"
          srcSet={toSrcset(shot.wide.avif)}
          sizes={WIDE_SIZES}
        />
        <source
          type="image/webp"
          srcSet={toSrcset(shot.wide.webp)}
          sizes={WIDE_SIZES}
        />
        <img
          src={fallback.src}
          width={fallback.width}
          height={fallback.height}
          alt=""
          decoding="async"
          // lazy: the overlay is display:none unless the intro plays, so
          // nobody else downloads the reel. Shot 1 is preloaded by the head
          // script when it does play.
          loading="lazy"
          fetchPriority={first ? "high" : "low"}
        />
      </picture>
      <figcaption className={styles.caption}>
        <span className={styles.tag}>
          {tag.split("//")[0]}
          <span className={styles.slash}>{"//"}</span>
          <span className={styles.index}>{tag.split("//")[1]}</span>
        </span>
        <b className={styles.verb} data-verb={shot.verb}>
          {shot.verb}
        </b>
        <i className={styles.line}>{shot.line}</i>
      </figcaption>
    </figure>
  );
}
