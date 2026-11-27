"use client";

import {
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";

import { GridBackdrop, HudMeta, Pill, Tag } from "@/components/hud";
import { refreshAll, useEngine, type Engine } from "@/components/motion/engine";
import { coverImage } from "@/components/project/cover";
import { refreshPriorityFor } from "@/components/shell/scenes";
import { EASE_OUT } from "@/components/three/easing";

import { DrumFaces } from "./DrumFaces";
import { DrumIndex } from "./DrumIndex";
import {
  clamp,
  dragRotation,
  phaseSeconds,
  planTransition,
  snapRotation,
  type DrumState,
} from "./drum-math";
import {
  announcement,
  counterLabel,
  homePinScreens,
  homeStateFor,
  segmentAt,
  segmentForIndex,
  segmentScroll,
} from "./drum-state";
import {
  DrumView,
  attachDrag,
  focusFace,
  isDrumFocusing,
  isSettledFront,
} from "./drum-view";
import { projectHref, type ProjectCardData } from "./ProjectCard.data";
import { useMediaQuery } from "./use-media-query";
import styles from "./works.module.css";

/** Where the ring -> drum pins: tablet and desktop, tall enough to hold it. */
export const WORKS_PIN_QUERY = "(min-width: 768px) and (min-height: 520px)";

const TITLE = "Works ’26";

export type WorksRingProps = {
  /** The six flagships, one per code, as plain card data. */
  cards: readonly ProjectCardData[];
  /** The archive (`/work/`): the scene's way out. */
  archiveHref: string;
};

/**
 * WORKS '26 on the home page (master plan section 6 scene 5, section 8).
 *
 * The server renders the baseline: the flagships as stacked cards with a
 * sticky big name (phones), a plain grid from 768px. That is what phones,
 * reduced motion, `?qa=freeze` and no-JS visitors keep. On tablet and
 * desktop with the motion engine, the scene becomes a pinned stage
 * (50svh + 6 x 50svh): a hexagon ring of the six cards that folds into a
 * vertical drum and turns one card per step. Steps are thresholds of the
 * pin's progress that fire timed tweens (no ScrollTrigger snap); drag,
 * the arrow keys, the index list and a click on a neighbour scroll to
 * their step, so the scroll position stays the one source of truth.
 */
export function WorksRing({ cards, archiveHref }: WorksRingProps) {
  const engine = useEngine();
  const wide = useMediaQuery(WORKS_PIN_QUERY);
  if (engine && wide && cards.length > 0) {
    return (
      <WorksStage cards={cards} engine={engine} archiveHref={archiveHref} />
    );
  }
  return <WorksList cards={cards} archiveHref={archiveHref} />;
}

function ArchiveLink({
  href,
  className,
}: {
  href: string;
  className?: string;
}) {
  return (
    <Pill
      variant="solid"
      href={href}
      className={className}
      data-works-archive=""
    >
      {"Open archive "}
      <span aria-hidden="true">→</span>
    </Pill>
  );
}

function Meta({ count }: { count: number }) {
  return (
    <HudMeta
      className={styles.meta}
      items={[TITLE, `${count} flagships`, "one per code"]}
    />
  );
}

/* --- the baseline ---------------------------------------------------------- */

function WorksList({ cards, archiveHref }: WorksRingProps) {
  return (
    <div className={styles.baseline} data-works-mode="list">
      <header className={styles.head}>
        <Meta count={cards.length} />
        <h2 id="works-title" className={styles.title}>
          {TITLE}
        </h2>
      </header>
      <ol className={styles.stack} aria-label="Flagship projects">
        {cards.map((card) => (
          <li key={card.slug} className={styles.item}>
            <FlagshipCard card={card} />
          </li>
        ))}
      </ol>
      <ArchiveLink href={archiveHref} className={styles.listArchive} />
    </div>
  );
}

/**
 * One flagship: a big name that sticks under the nav while its card
 * scrolls past (phones), then the cover, tag and summary. The name is the
 * link; the cover repeats it for pointers only.
 */
function FlagshipCard({ card }: { card: ProjectCardData }) {
  const image = coverImage(card, [640, 960]);
  const href = projectHref(card.slug);
  return (
    <article className={styles.flagship} data-flagship={card.slug}>
      <h3 className={styles.flagName} data-flagship-name="">
        <a className={styles.flagLink} href={href}>
          {card.title}
        </a>
      </h3>
      <a
        className={styles.flagCover}
        href={href}
        tabIndex={-1}
        aria-hidden="true"
      >
        <picture>
          {image.avifSrcSet ? (
            <source
              type="image/avif"
              srcSet={image.avifSrcSet}
              sizes="(min-width: 768px) 30vw, 92vw"
            />
          ) : null}
          <img
            src={image.src}
            srcSet={image.srcSet}
            sizes={image.srcSet ? "(min-width: 768px) 30vw, 92vw" : undefined}
            width={image.w}
            height={image.h}
            alt=""
            decoding="async"
            loading="lazy"
          />
        </picture>
      </a>
      <p className={styles.flagMeta}>
        <Tag label={card.tag} />
        <span className={styles.flagYear}>{card.year}</span>
      </p>
      <p className={styles.flagSummary}>{card.summary}</p>
    </article>
  );
}

/* --- the pinned ring -> drum ----------------------------------------------- */

type StageApi = {
  /** Scroll to a segment (0 ring, 1..N a card) and show it. */
  go(segment: number): void;
};

function WorksStage({
  cards,
  engine,
  archiveHref,
}: WorksRingProps & { engine: Engine }) {
  const n = cards.length;
  const stageRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const assemblyRef = useRef<HTMLDivElement>(null);
  const cardsRef = useRef(cards);
  const api = useRef<StageApi | null>(null);
  /** The card at the front, or -1 while the ring shows. */
  const [active, setActive] = useState(-1);
  const activeRef = useRef(-1);
  const [message, setMessage] = useState("");

  useLayoutEffect(() => {
    cardsRef.current = cards;
  }, [cards]);

  useLayoutEffect(() => {
    const stage = stageRef.current;
    const viewport = viewportRef.current;
    const assembly = assemblyRef.current;
    if (!stage || !viewport || !assembly) return;
    const { gsap, ScrollTrigger, lenis } = engine;

    // The home drum runs one way through the six cards with the scroll, so
    // its rotation is bounded even though six cards could wrap.
    const view = new DrumView(viewport, assembly, {
      count: n,
      ring: true,
      noWrap: true,
    });
    view.measure();

    const state: DrumState = { fold: 0, rotation: 0 };
    let segment = -1;
    /** While we scroll to a segment ourselves, the ones on the way are skipped. */
    let pending: number | null = null;
    let pendingTimer: ReturnType<typeof setTimeout> | undefined;
    let timeline: ReturnType<typeof gsap.timeline> | null = null;
    let dragFrom: number | null = null;
    /** Set at teardown: nothing the scene scheduled may touch it afterwards. */
    let disposed = false;
    /** The latest `go`: an older scroll's completion is stale and ignored. */
    let goId = 0;

    const paint = () => {
      view.render(state);
      stage.dataset.state = state.fold >= 0.5 ? "drum" : "ring";
    };

    const show = (next: number, immediate: boolean) => {
      if (disposed) return;
      segment = next;
      const target = homeStateFor(next);
      const front = target.fold === 1 ? target.rotation : -1;
      activeRef.current = front;
      setActive(front);
      if (front >= 0) {
        setMessage(announcement(front, n, cardsRef.current[front].title));
      }
      if (next === n) stage.dataset.end = "";
      else delete stage.dataset.end;

      timeline?.kill();
      timeline = null;
      if (immediate) {
        state.fold = target.fold;
        state.rotation = target.rotation;
        paint();
        return;
      }
      const phases = planTransition(state, target);
      if (phases.length === 0) {
        paint();
        return;
      }
      timeline = gsap.timeline({ onUpdate: paint, onComplete: paint });
      let turnedTo = state.rotation;
      for (const phase of phases) {
        if (phase.kind === "fold") {
          timeline.to(state, {
            fold: phase.to,
            duration: phaseSeconds(1),
            ease: EASE_OUT,
          });
        } else {
          timeline.to(state, {
            rotation: phase.to,
            duration: phaseSeconds(phase.to - turnedTo),
            ease: EASE_OUT,
          });
          turnedTo = phase.to;
        }
      }
    };

    const onSegment = (next: number) => {
      if (disposed) return;
      if (pending !== null) {
        if (next !== pending) return;
        pending = null;
      }
      if (next !== segment) show(next, false);
    };

    const trigger = ScrollTrigger.create({
      trigger: stage,
      pin: true,
      start: "top top",
      // the stage is 100svh tall, so this is 50svh + 6 x 50svh
      end: () => `+=${Math.round(stage.offsetHeight * homePinScreens(n))}`,
      invalidateOnRefresh: true,
      refreshPriority: refreshPriorityFor("works"),
      onUpdate: (self) => onSegment(segmentAt(self.progress, n)),
      onRefresh: () => {
        view.measure();
        paint();
      },
    });

    const settle = () => {
      clearTimeout(pendingTimer);
      if (disposed) return;
      pending = null;
      onSegment(segmentAt(trigger.progress, n));
    };

    /** Show a segment now and scroll the page to it. */
    const go = (next: number) => {
      if (disposed) return;
      const to = clamp(next, 0, n);
      const id = ++goId;
      show(to, false);
      pending = to;
      clearTimeout(pendingTimer);
      pendingTimer = setTimeout(settle, 1500);
      // Stop the scroll still running from an earlier key first. Lenis drops
      // a scrollTo whose target equals its own (not yet advanced) target and
      // leaves the older animation running, so a reversal inside one frame
      // used to scroll the page to the first key's card while the drum
      // showed the last one's. Stopping and starting resets Lenis (only
      // when it is not already stopped, so no other lock is lifted), and the
      // new target is then compared with where the page really is.
      if (!lenis.isStopped) {
        lenis.stop();
        lenis.start();
      }
      lenis.scrollTo(segmentScroll(trigger.start, trigger.end, to, n), {
        duration: 0.7,
        easing: EASE_OUT,
        // Lenis calls this at once when the page is already there
        onComplete: () => {
          if (id === goId) settle();
        },
      });
    };
    api.current = { go };

    // Drag (mouse only): on the drum it turns under the pointer and snaps
    // with its velocity; on the ring a pull down folds it. Touch scrolls the
    // page natively (touch-action: pan-y) and the pin's thresholds turn the
    // drum, so a finger is never trapped in the pin.
    const detachDrag = attachDrag(
      viewport,
      {
        onStart() {
          timeline?.kill();
          timeline = null;
          // grabbing the drum while it is still folding finishes the fold
          // (it only folds at rotation 0, so nothing jumps sideways)
          if (segment >= 1 && state.fold < 1) {
            state.fold = 1;
            paint();
          }
          dragFrom = state.fold >= 1 ? state.rotation : null;
        },
        onMove(deltaY) {
          if (dragFrom === null) return;
          state.rotation = dragRotation(
            view.layout,
            dragFrom,
            deltaY,
            view.stepPx
          );
          paint();
        },
        onEnd(deltaY, velocity) {
          if (dragFrom === null) {
            if (deltaY > 0) go(Math.max(1, segment));
            else show(segment, false);
            return;
          }
          const to = snapRotation(
            view.layout,
            dragFrom,
            state.rotation,
            velocity / view.stepPx
          );
          dragFrom = null;
          go(segmentForIndex(to));
        },
      },
      { nativeTouch: true }
    );

    // Up / down step through the scene; past either end they scroll on.
    // Focus on a card moves to the new front card, so it never sits on a
    // card that turns away (and goes inert).
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
        return;
      const delta =
        event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
      const next = segment + delta;
      if (delta === 0 || next < 0 || next > n) return;
      event.preventDefault();
      const onCard =
        event.target instanceof Element &&
        event.target.closest("[data-face-index]") !== null;
      go(next);
      if (onCard) focusFace(assembly, Math.max(0, next - 1));
    };
    stage.addEventListener("keydown", onKey);

    refreshAll();
    show(segmentAt(trigger.progress, n), true);

    return () => {
      disposed = true;
      goId++;
      api.current = null;
      detachDrag();
      stage.removeEventListener("keydown", onKey);
      clearTimeout(pendingTimer);
      timeline?.kill();
      trigger.kill();
      delete stage.dataset.state;
      delete stage.dataset.end;
      refreshAll();
    };
  }, [engine, n]);

  // Only the settled front card opens; any other turns to the front first
  // (a mouse press may already have started that turn through focus).
  const onFaceClick = (index: number, event: MouseEvent<HTMLAnchorElement>) => {
    if (isSettledFront(event.currentTarget) || !api.current) return;
    event.preventDefault();
    api.current.go(segmentForIndex(index));
  };

  const onFaceFocus = (index: number) => {
    if (isDrumFocusing() || index === activeRef.current) return;
    api.current?.go(segmentForIndex(index));
  };

  const card = active >= 0 ? cards[active] : null;

  return (
    // React owns this wrapper; ScrollTrigger may wrap the stage in a pin
    // spacer inside it, which React never has to know about.
    <div className={styles.pinHost} data-works-mode="drum">
      <div
        ref={stageRef}
        className={styles.stage}
        data-works-stage=""
        data-state="ring"
      >
        <GridBackdrop className={styles.grid} />
        <header className={styles.stageHead}>
          <Meta count={n} />
        </header>

        <h2 id="works-title" className={styles.ringTitle}>
          {TITLE}
        </h2>

        <div className={styles.name} aria-hidden="true">
          {card ? (
            <NameRoll key={card.slug}>
              <span className={styles.nameTag}>
                <Tag label={card.tag} />
              </span>
              <span className={styles.nameText}>{card.title}</span>
              <span className={styles.nameSummary}>{card.summary}</span>
            </NameRoll>
          ) : null}
        </div>

        <DrumFaces
          cards={cards}
          indices={cards.map((_, i) => i)}
          viewportRef={viewportRef}
          assemblyRef={assemblyRef}
          onFaceClick={onFaceClick}
          onFaceFocus={onFaceFocus}
          sizes="30vw"
          touchScroll
          className={styles.drum}
        />

        <DrumIndex
          cards={cards}
          active={active}
          onSelect={(index) => api.current?.go(segmentForIndex(index))}
          label="Flagship index"
          className={styles.index}
        />

        <p className="sr-only" role="status" aria-live="polite">
          {message}
        </p>

        <div className={styles.foot}>
          <Pill variant="outline" className={styles.hint}>
            Scroll or drag to cycle
          </Pill>
          <span className={styles.counter} aria-hidden="true">
            {counterLabel(Math.max(active, 0), n)}
          </span>
          <ArchiveLink href={archiveHref} className={styles.stageArchive} />
        </div>
      </div>
    </div>
  );
}

/** The big name rolls in from below each time the card changes (keyed). */
function NameRoll({ children }: { children: ReactNode }) {
  return <span className={styles.roll}>{children}</span>;
}
