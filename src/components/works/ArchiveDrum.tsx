"use client";

import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
  type ReactNode,
} from "react";

import { GridBackdrop, Pill, Tag } from "@/components/hud";
import {
  startScroll,
  stopScroll,
  useEngine,
  type Engine,
} from "@/components/motion/engine";
import { isCoarsePointer } from "@/components/motion/motion";
import { useMotionAllowed } from "@/components/motion/use-motion-allowed";
import { EASE_OUT } from "@/components/three/easing";

import { DrumFaces } from "./DrumFaces";
import { DrumIndex } from "./DrumIndex";
import {
  createWheelStepper,
  dragRotation,
  drumLayout,
  indexAt,
  limitRotation,
  phaseSeconds,
  renderedIndices,
  rotationFor,
  snapRotation,
  stepTarget,
  wheelPixels,
  type DrumState,
} from "./drum-math";
import {
  announcement,
  counterLabel,
  indexFromSearch,
  searchWithIndex,
} from "./drum-state";
import {
  DrumView,
  attachDrag,
  focusFace,
  isDrumFocusing,
  isSettledFront,
} from "./drum-view";
import type { ProjectCardData } from "./ProjectCard.data";
import styles from "./archive-drum.module.css";

export type ArchiveDrumProps = {
  cards: readonly ProjectCardData[];
  /** The drum's accessible name, e.g. "All projects". */
  label: string;
  /** The server-rendered list (ListView): the baseline and the List view. */
  children: ReactNode;
};

type View = "drum" | "list";

/** The scroll lock this page holds while the drum is the page. */
const LOCK = "work-drum";
/** PgUp / PgDn turn this many cards. */
const PAGE_STEPS = 3;

/**
 * /work and /work/[code]: the archive drum over the server-rendered list.
 *
 * The list is the baseline (no JS: the list alone, no toggle). With the
 * motion engine the drum is the default view and IS the page: Lenis is
 * stopped and the drum owns the wheel (60 px a step, re-armed after
 * 150 ms of quiet), drag (snaps with its velocity), the keys (up/down,
 * PgUp/PgDn, Home/End), the index list and clicks (a neighbour turns to
 * the front; the front card opens). The card is kept in `?i=` (1-based)
 * with replaceState and announced through aria-live. "List" swaps back.
 *
 * With motion off (reduced motion, `?qa=freeze`: there is no engine) the
 * List stays the default but the toggle is offered: the drum then steps
 * instantly (no tween, no Lenis) and leaves the page's scroll alone, so
 * the wheel and the page keys scroll the page as usual; the keys turn the
 * drum only while focus is inside it.
 */
export function ArchiveDrum({ cards, label, children }: ArchiveDrumProps) {
  const engine = useEngine();
  const motion = useMotionAllowed();
  // false on the server and while hydrating: no toggle without JS
  const hydrated = useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false
  );
  const still = hydrated && !motion;
  const [chosen, setChosen] = useState<View | null>(null);
  const canDrum = cards.length > 0 && (engine !== null || still);
  const view = chosen ?? (still ? "list" : "drum");
  const drum = canDrum && view === "drum";

  return (
    <div className={styles.views} data-archive-view={drum ? "drum" : "list"}>
      {canDrum ? <ViewToggle view={view} onChange={setChosen} /> : null}
      {/* First in the DOM: the page's list stays the first <ol> in main. */}
      <div className={styles.list} hidden={drum} data-archive-list="">
        {children}
      </div>
      {drum ? (
        <ArchiveStage cards={cards} label={label} engine={engine} />
      ) : null}
    </div>
  );
}

const subscribeNever = () => () => {};

function ViewToggle({
  view,
  onChange,
}: {
  view: View;
  onChange(view: View): void;
}) {
  return (
    <div className={styles.toggle} role="group" aria-label="View">
      {(["drum", "list"] as const).map((v) => (
        <Pill
          key={v}
          as="button"
          variant={view === v ? "solid" : "outline"}
          aria-pressed={view === v}
          onClick={() => onChange(v)}
          data-view-toggle={v}
        >
          {v === "drum" ? "Drum" : "List"}
        </Pill>
      ))}
    </div>
  );
}

type StageApi = {
  /** Turn to whole-step rotation `target` (clamped or wrapped). */
  goTo(target: number): void;
  /** The rotation the drum is heading for. */
  target(): number;
};

function ArchiveStage({
  cards,
  label,
  engine,
}: {
  cards: readonly ProjectCardData[];
  label: string;
  /** Null with motion off: the drum then steps instantly. */
  engine: Engine | null;
}) {
  const n = cards.length;
  // Which cards are rendered only depends on N (the +-3 window above 12).
  const shape = useMemo(() => drumLayout(n, 1, 0), [n]);
  const [initial] = useState(() =>
    typeof window === "undefined"
      ? 0
      : (indexFromSearch(window.location.search, n) ?? 0)
  );
  const [active, setActive] = useState(initial);
  const [centre, setCentre] = useState(initial);
  const [message, setMessage] = useState("");
  const [coarse] = useState(isCoarsePointer);

  const stageRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const assemblyRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<DrumView | null>(null);
  const stateRef = useRef<DrumState>({ fold: 1, rotation: initial });
  const activeRef = useRef(initial);
  const cardsRef = useRef(cards);
  const api = useRef<StageApi | null>(null);

  useLayoutEffect(() => {
    cardsRef.current = cards;
  }, [cards]);

  useLayoutEffect(() => {
    const stage = stageRef.current;
    const viewport = viewportRef.current;
    const assembly = assemblyRef.current;
    if (!stage || !viewport || !assembly) return;
    const state = stateRef.current;

    const view = new DrumView(viewport, assembly, { count: n, ring: false });
    viewRef.current = view;
    view.measure();

    let target = state.rotation;
    let tween: { kill(): unknown } | null = null;
    let centreNow = Math.round(state.rotation);

    const frame = () => {
      view.render(state);
      const c = Math.round(state.rotation);
      if (c !== centreNow) {
        centreNow = c;
        setCentre(c);
      }
    };

    const select = (index: number) => {
      if (index === activeRef.current) return;
      activeRef.current = index;
      setActive(index);
      setMessage(announcement(index, n, cardsRef.current[index].title));
      const { pathname, search, hash } = window.location;
      window.history.replaceState(
        window.history.state,
        "",
        `${pathname}${searchWithIndex(search, index)}${hash}`
      );
    };

    const goTo = (to: number) => {
      target = limitRotation(view.layout, Math.round(to));
      select(indexAt(view.layout, target));
      tween?.kill();
      tween = null;
      if (!engine) {
        // motion off: no tween, the drum is simply there
        state.rotation = target;
        frame();
        return;
      }
      tween = engine.gsap.to(state, {
        rotation: target,
        duration: phaseSeconds(target - state.rotation),
        ease: EASE_OUT,
        onUpdate: frame,
        onComplete: frame,
      });
    };
    api.current = { goTo, target: () => target };

    // The drum is the page: back to the top, then hold the scroll (with
    // motion off the page keeps scrolling natively and nothing is held).
    if (engine) {
      engine.lenis.scrollTo(0, { immediate: true, force: true });
      stopScroll(LOCK);
    }

    const wheel = createWheelStepper();
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey) return; // pinch zoom
      const where = event.target instanceof Element ? event.target : null;
      if (where?.closest("dialog, [data-lenis-prevent]")) return;
      event.preventDefault();
      const delta =
        Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : 0;
      const step = wheel.push(
        wheelPixels(delta, event.deltaMode, window.innerHeight),
        event.timeStamp
      );
      if (step !== 0) goTo(stepTarget(view.layout, target, step));
    };

    const onKey = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey
      )
        return;
      const where = event.target instanceof Element ? event.target : null;
      const inStage = where?.closest("[data-archive-stage]") != null;
      // with the page scrolling natively the keys are the page's, unless
      // focus is inside the drum
      const onPage = engine
        ? where === document.body ||
          where?.id === "main" ||
          where?.closest("#archive") != null
        : inStage;
      if (!onPage || where?.closest("input, textarea, select, dialog")) return;
      const last = n - 1;
      let to: number | null = null;
      if (event.key === "ArrowDown") to = stepTarget(view.layout, target, 1);
      else if (event.key === "ArrowUp")
        to = stepTarget(view.layout, target, -1);
      else if (event.key === "PageDown")
        to = stepTarget(view.layout, target, PAGE_STEPS);
      else if (event.key === "PageUp")
        to = stepTarget(view.layout, target, -PAGE_STEPS);
      else if (event.key === "Home") to = rotationFor(view.layout, 0, target);
      else if (event.key === "End") to = rotationFor(view.layout, last, target);
      if (to === null) return;
      event.preventDefault();
      goTo(to);
      // focus on a card follows the front card (one that turns away goes
      // inert and would drop focus)
      if (where?.closest("[data-face-index]")) {
        focusFace(assembly, indexAt(view.layout, target));
      }
    };

    let dragFrom = 0;
    const detachDrag = attachDrag(viewport, {
      onStart() {
        tween?.kill();
        dragFrom = state.rotation;
      },
      onMove(deltaY) {
        state.rotation = dragRotation(
          view.layout,
          dragFrom,
          deltaY,
          view.stepPx
        );
        frame();
      },
      onEnd(_deltaY, velocity) {
        goTo(
          snapRotation(
            view.layout,
            dragFrom,
            state.rotation,
            velocity / view.stepPx
          )
        );
      },
    });

    const resize =
      typeof ResizeObserver === "function"
        ? new ResizeObserver(() => {
            view.measure();
            view.render(state);
          })
        : null;
    resize?.observe(viewport);

    if (engine) window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKey);
    view.render(state);

    return () => {
      api.current = null;
      viewRef.current = null;
      tween?.kill();
      resize?.disconnect();
      detachDrag();
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKey);
      if (engine) startScroll(LOCK);
      // settle where it was heading, for the next mount (List -> Drum)
      state.rotation = target;
    };
  }, [engine, n]);

  // A new window of faces (above 12 cards): place them before paint.
  useLayoutEffect(() => {
    viewRef.current?.render(stateRef.current);
  }, [centre]);

  const turnTo = (index: number) => {
    const a = api.current;
    if (a) a.goTo(rotationFor(shape, index, a.target()));
  };

  // Only the settled front card opens; any other turns to the front first.
  const onFaceClick = (index: number, event: MouseEvent<HTMLAnchorElement>) => {
    if (isSettledFront(event.currentTarget)) return;
    event.preventDefault();
    turnTo(index);
  };

  const onFaceFocus = (index: number) => {
    if (isDrumFocusing() || index === activeRef.current) return;
    turnTo(index);
  };

  const card = cards[active];

  return (
    <div
      ref={stageRef}
      className={styles.stage}
      data-archive-stage=""
      data-still={engine ? undefined : ""}
      role="region"
      aria-roledescription="carousel"
      aria-label={label}
    >
      <GridBackdrop className={styles.grid} />

      <div className={styles.name} aria-hidden="true">
        <span key={card.slug} className={styles.roll}>
          <span className={styles.nameTag}>
            <Tag label={card.tag} />
            <span className={styles.nameYear}>{card.year}</span>
          </span>
          <span className={styles.nameText}>{card.title}</span>
          <span className={styles.nameSummary}>{card.summary}</span>
        </span>
      </div>

      <DrumFaces
        cards={cards}
        indices={renderedIndices(shape, centre)}
        viewportRef={viewportRef}
        assemblyRef={assemblyRef}
        onFaceClick={onFaceClick}
        onFaceFocus={onFaceFocus}
        sizes="(min-width: 768px) 28vw, 80vw"
        className={styles.drum}
      />

      <DrumIndex
        cards={cards}
        active={active}
        onSelect={turnTo}
        label={`${label}: index`}
        className={styles.index}
      />

      <p className="sr-only" role="status" aria-live="polite">
        {message}
      </p>

      <div className={styles.foot}>
        <span className={styles.counter} data-drum-counter="">
          {counterLabel(active, n)}
        </span>
        <Pill variant="outline" className={styles.hint}>
          {coarse ? "Swipe to cycle" : "Scroll or drag to cycle"}
        </Pill>
      </div>
    </div>
  );
}
