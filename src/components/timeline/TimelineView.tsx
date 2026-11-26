import type { ReactNode } from "react";

import { HudMeta, Pill, Tag } from "@/components/hud";
import { cx } from "@/lib/cx";

import { counterLabel } from "./timeline-math";
import type { TimelineData, TimelineSlide } from "./timeline-data";
import { TimelineStage } from "./TimelineStage";
import styles from "./Timeline.module.css";

/**
 * The timeline's markup, server-rendered from plain data. Its static layout
 * is the vertical list with sticky month headers: what phones, reduced
 * motion, ?qa=freeze and no-JS visitors get. TimelineStage switches it to
 * the pinned horizontal track (stage[data-mode="track"]) where it can.
 *
 * The parts are found by data attributes, so this stays server-only:
 *   [data-timeline-viewport]    the clipped window the track moves in
 *   [data-timeline-track]       the row that travels (and leans)
 *   [data-timeline-ghost]       the giant month words, drifting at 0.5x
 *   [data-timeline-slide]       one per month, then NOW
 *   [data-smear="red|blue"]     aria-hidden copies of the big words
 *   [data-timeline-pill]        the month pills, bottom-left
 */
export function TimelineView({ data }: { data: TimelineData }) {
  const { meta, slides } = data;

  return (
    <TimelineStage className={styles.stage}>
      <div className={styles.hud}>
        {meta.length > 0 && <HudMeta className={styles.kicker} items={meta} />}
        <p
          className={styles.counter}
          aria-hidden="true"
          data-timeline-counter=""
        >
          {counterLabel(-1, slides.length)}
        </p>
        <span className={styles.progress} aria-hidden="true">
          <span className={styles.progressFill} data-timeline-progress="" />
        </span>
      </div>

      <div className={styles.viewport} data-timeline-viewport="">
        <div className={styles.ghost} aria-hidden="true" data-timeline-ghost="">
          {slides.map((slide) => (
            <span
              key={slide.key}
              className={styles.ghostWord}
              data-timeline-ghost-word=""
            >
              {slide.ghost}
            </span>
          ))}
        </div>

        <div className={styles.track} data-timeline-track="">
          <header className={styles.intro} data-timeline-intro="">
            <h2 id="timeline-title" className={styles.title}>
              <SmearWord className={styles.titleWord}>
                {"Where I’ve been"}
              </SmearWord>
            </h2>
            <p className={styles.lead}>{"What I built, month by month."}</p>
          </header>

          {slides.length > 0 ? (
            <ol className={styles.months}>
              {slides.map((slide) => (
                <Slide key={slide.key} slide={slide} />
              ))}
            </ol>
          ) : (
            <p className={styles.empty}>{"Nothing here yet."}</p>
          )}
        </div>
      </div>

      {slides.length > 0 && (
        <nav
          className={styles.pills}
          aria-label="Timeline months"
          data-timeline-pills=""
        >
          <ul className={styles.pillList}>
            {slides.map((slide, i) => (
              <li key={slide.key}>
                <Pill
                  variant="outline"
                  href={`#${slide.id}`}
                  className={styles.pill}
                  data-timeline-pill={String(i)}
                >
                  {slide.pill}
                  {slide.pillDetail && (
                    <span className="sr-only">{` ${slide.pillDetail}`}</span>
                  )}
                </Pill>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </TimelineStage>
  );
}

function Slide({ slide }: { slide: TimelineSlide }) {
  const extra = slide.heading.slice(slide.word.length);
  return (
    <li id={slide.id} className={styles.slide} data-timeline-slide="">
      <div className={styles.slideHead}>
        <h3 className={styles.month}>
          <SmearWord className={styles.word}>{slide.word}</SmearWord>
          {extra && <span className="sr-only">{extra}</span>}
        </h3>
        <HudMeta className={styles.meta} items={slide.meta} />
      </div>

      <ul className={styles.items}>
        {slide.items.map((item) => (
          <li key={item.slug} className={styles.item}>
            <p className={styles.itemMeta}>
              <Tag label={item.tag} />
              {item.statusLabel && (
                <span className={styles.status}>{item.statusLabel}</span>
              )}
            </p>
            <a className={styles.itemLink} href={item.href}>
              {item.title}
            </a>
            <p className={styles.summary}>{item.summary}</p>
          </li>
        ))}
      </ul>

      {slide.key === "now" && (
        <p className={styles.more}>
          <Pill variant="solid" href="/work/">
            {"See all the work"}
          </Pill>
        </p>
      )}
    </li>
  );
}

/**
 * Big type with its smear: the word, plus two aria-hidden copies (red, blue)
 * stacked behind it. At rest they sit exactly under the word and are
 * transparent; the smear moves them apart by transform only.
 */
function SmearWord({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <span className={cx(styles.smearHost, className)}>
      {children}
      <span
        className={cx(styles.copy, styles.red)}
        aria-hidden="true"
        data-smear="red"
      >
        {children}
      </span>
      <span
        className={cx(styles.copy, styles.blue)}
        aria-hidden="true"
        data-smear="blue"
      >
        {children}
      </span>
    </span>
  );
}
