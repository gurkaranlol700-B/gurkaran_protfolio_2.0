"use client";

import dynamic from "next/dynamic";
import {
  Component,
  useCallback,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import { useEngine } from "@/components/motion/engine";
import { isCoarsePointer } from "@/components/motion/motion";
import { useMountGate } from "@/components/motion/mount-gate";
import { useInView } from "@/components/motion/use-in-view";
import { cx } from "@/lib/cx";

import { RibbonDriver } from "./ribbon-driver";
import type { RibbonItem } from "./ribbon-items";
import { formatCount, indexAt } from "./ribbon-math";
import { whilePinnable } from "./ribbon-pin";
import { textureSources } from "./ribbon-textures";
import type { RibbonFrameloop } from "./RibbonCanvas";
import styles from "./ribbon.module.css";

// three.js and R3F load only when the WebGL ribbon mounts.
const RibbonCanvas = dynamic(() => import("./RibbonCanvas"), { ssr: false });

/*
 * The Selected-work scene's island. The server renders the static row (what
 * phones, reduced motion, ?qa=freeze and no-JS visitors see); this only
 * enhances it, through data attributes the CSS reads:
 *
 *   stage[data-mode="pin"]   from 768px wide and 600px tall, with the
 *                            engine (ribbon-pin.ts): the 100svh pinned
 *                            panel, the DOM cards on the cylinder, the
 *                            shared caption
 *   stage[data-gl]           "idle" | "loading" | "ready" | "lost" |
 *                            "error": the WebGL ribbon's state; at "ready"
 *                            the DOM cards' pictures fade out over it
 *   stage[data-rendering]    "always" (pinned) | "demand" (near the
 *                            screen) | "paused" (off it): the canvas's loop
 *   stage[data-active]       the centre card's index (0-based)
 *   stage[data-offset]       the scrubbed offset; [data-frames] frames drawn
 *                            and [data-shift] the last frame's RGB shift
 *
 * Gates (the kit's): the canvas mounts once the pin is on, WebGL exists,
 * the mount gate is open (after-load idle on desktop, a first interaction on
 * touch) and the stage has come within one viewport of the screen. It
 * draws only while the band is on screen. It unmounts (disposing every GPU
 * resource) when the pin goes: under 768 x 600px, or motion switched off.
 */

export type RibbonStageProps = {
  className?: string;
  items: readonly RibbonItem[];
  /** The scene's heading (server-rendered). */
  head: ReactNode;
  /** The server-rendered row of cards (the `<ol data-ribbon-track>`). */
  children: ReactNode;
};

type Phase = "loading" | "ready" | "lost" | "error";

const subscribeNever = () => () => {};
const serverFalse = () => false;

function hasWebGL(): boolean {
  return (
    typeof window !== "undefined" &&
    ("WebGL2RenderingContext" in window || "WebGLRenderingContext" in window)
  );
}

/** A WebGL failure leaves the DOM ribbon in place. */
class GlBoundary extends Component<
  { onError: () => void; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function RibbonStage({
  className,
  items,
  head,
  children,
}: RibbonStageProps) {
  const [driver] = useState(() => new RibbonDriver());
  const [coarse] = useState(isCoarsePointer);
  const engine = useEngine();
  const gateOpen = useMountGate();
  const webgl = useSyncExternalStore(subscribeNever, hasWebGL, serverFalse);
  // mount one viewport early; draw only while the band is on screen
  const { ref: stageRef, seen: wasNear } = useInView<HTMLDivElement>({
    rootMargin: "100% 0px",
  });
  const { ref: bandRef, inView: onScreen } = useInView<HTMLDivElement>({
    rootMargin: "0px",
  });
  const n = items.length;

  const [pinMode, setPinMode] = useState(false);
  const [phase, setPhase] = useState<Phase>("loading");

  // Tablet and desktop (not a phone on its side) with the engine: the pin.
  // The engine is null under reduced motion and ?qa=freeze, so those keep
  // the static row.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !engine || n === 0) return;
    return whilePinnable(stage, engine, driver, setPinMode);
  }, [engine, driver, stageRef, n]);

  const pinned = useSyncExternalStore(
    driver.subscribe,
    () => driver.pinned,
    serverFalse
  );
  const active = useSyncExternalStore(
    driver.subscribe,
    () => indexAt(driver.offset, n),
    () => 0
  );

  // Frames drawn, their RGB shift and the scrubbed offset, mirrored for
  // tests and QA without a re-render per frame.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    driver.observeFrames((frames, shift) => {
      stage.dataset.frames = String(frames);
      stage.dataset.shift = shift.toFixed(4);
    });
    const unsubscribe = driver.subscribe(() => {
      stage.dataset.offset = driver.offset.toFixed(2);
    });
    return () => {
      driver.observeFrames(null);
      unsubscribe();
      delete stage.dataset.frames;
      delete stage.dataset.shift;
      delete stage.dataset.offset;
    };
  }, [driver, stageRef]);

  const mounted = pinMode && webgl && gateOpen && wasNear && phase !== "error";
  // a fresh mount must draw its first frame again before the cards hide
  const [wasMounted, setWasMounted] = useState(mounted);
  if (mounted !== wasMounted) {
    setWasMounted(mounted);
    if (!mounted && phase !== "error") setPhase("loading");
  }
  const glState = phase === "error" ? "error" : mounted ? phase : "idle";
  const frameloop: RibbonFrameloop = !onScreen
    ? "never"
    : pinned
      ? "always"
      : "demand";

  // "error" is final: a late callback from a dead canvas changes nothing
  const onReady = useCallback(
    () => setPhase((p) => (p === "error" ? p : "ready")),
    []
  );
  const onLost = useCallback(
    () => setPhase((p) => (p === "error" ? p : "lost")),
    []
  );
  const onRestored = useCallback(
    () => setPhase((p) => (p === "error" ? p : "ready")),
    []
  );
  const onError = useCallback(() => setPhase("error"), []);
  const sourcesFor = useCallback(
    () =>
      textureSources(
        stageRef.current ?? document,
        items.map((item) => item.texture)
      ),
    [items, stageRef]
  );

  const current = items[active];

  return (
    <div
      ref={stageRef}
      className={cx(styles.stage, className)}
      data-ribbon-stage=""
      data-gl={glState}
      data-rendering={
        mounted ? (frameloop === "never" ? "paused" : frameloop) : undefined
      }
      data-active={pinMode ? active : undefined}
    >
      {head}
      <div className={styles.area}>
        <div ref={bandRef} className={styles.band} data-ribbon-band="">
          {mounted ? (
            <div className={styles.gl} aria-hidden="true">
              <GlBoundary onError={onError}>
                <RibbonCanvas
                  driver={driver}
                  sourcesFor={sourcesFor}
                  frameloop={frameloop}
                  onReady={onReady}
                  onLost={onLost}
                  onRestored={onRestored}
                  onError={onError}
                />
              </GlBoundary>
            </div>
          ) : null}
          {children}
        </div>
        {pinMode && current ? (
          <p
            className={styles.shared}
            aria-hidden="true"
            data-ribbon-caption=""
          >
            <span key={active} className={styles.sharedLine}>
              <span className={styles.name}>{current.title}</span>
              {" · "}
              <span>{current.summary}</span>
              {" · "}
              <span className={styles.count}>{formatCount(active, n)}</span>
            </span>
          </p>
        ) : null}
        {pinMode ? (
          <p className={styles.hint} aria-hidden="true">
            {coarse ? "Scroll or swipe" : "Scroll or drag"}
          </p>
        ) : null}
      </div>
    </div>
  );
}
