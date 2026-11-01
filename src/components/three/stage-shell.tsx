// Ported from vaid-jewellers src/components/three/stage-shell.tsx (V4). Changes: generic props (poster object, label, rootMargin, gate); bridge by context; QA freeze always shows the poster; no turntable keys.

"use client";

import {
  Component,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react";

import { useAfterLoad } from "@/components/motion/after-load";
import { useMountGate } from "@/components/motion/mount-gate";
import { useInView } from "@/components/motion/use-in-view";
import { useMotionAllowed } from "@/components/motion/use-motion-allowed";

import {
  StageBridgeContext,
  type StageBridge,
  type StageStatus,
} from "./stage-context";

export type StagePoster = {
  src: string;
  alt: string;
  width: number;
  height: number;
  /** The page's LCP candidate: fetch it at high priority instead of lazily. */
  priority?: boolean;
};

/**
 * When the 3D may mount, on top of "motion allowed, WebGL present, near the viewport":
 * - "visible": as soon as it is near the viewport.
 * - "idle": also wait for the page to load and go idle (motion/after-load).
 * - "interaction": also wait for the mount gate (motion/mount-gate): after-load
 *   idle on desktop, the first real interaction on touch screens.
 */
export type StageGate = "visible" | "idle" | "interaction";

export type StageShellProps = {
  /** Still image shown before the first 3D frame, and instead of 3D whenever 3D is off. */
  poster: StagePoster;
  /** Accessible description of the view (the root is `role="img"`). */
  label: string;
  /** How close to the viewport the stage must come before 3D mounts. Default "200px". */
  rootMargin?: string;
  /** Extra condition before 3D mounts. Default "visible". */
  gate?: StageGate;
  className?: string;
  onStatusChange?: (status: StageStatus) => void;
  /** The R3F scene (typically a next/dynamic, ssr:false component rendering <Stage>). */
  children: ReactNode;
};

const POSTER_FADE_MS = 400;
/** The portfolio in-out ease. */
const EASE_IN_OUT = "cubic-bezier(.76,0,.24,1)";

const ROOT: CSSProperties = { position: "relative" };
const LAYER: CSSProperties = { position: "absolute", inset: 0 };
const POSTER_IMG: CSSProperties = {
  display: "block",
  width: "100%",
  height: "100%",
  objectFit: "contain",
};

const subscribeNever = () => () => {};
const clientTrue = () => true;
const serverFalse = () => false;

function hasWebGL(): boolean {
  return (
    typeof window !== "undefined" &&
    ("WebGL2RenderingContext" in window || "WebGLRenderingContext" in window)
  );
}

class SceneBoundary extends Component<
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

/**
 * The DOM side of a 3D stage, with no three.js in it: decides whether 3D may
 * mount (hydrated, motion allowed, WebGL present, near the viewport, gate open),
 * shows the poster until the first frame and whenever 3D is off (reduced motion,
 * ?qa=freeze, no WebGL, context lost, error), and pauses rendering off-screen.
 *
 * Style by `data-status` ("idle" | "loading" | "ready" | "lost" | "error"); give
 * the root a size through `className`.
 */
export function StageShell({
  poster,
  label,
  rootMargin = "200px",
  gate = "visible",
  className,
  onStatusChange,
  children,
}: StageShellProps) {
  const hydrated = useSyncExternalStore(
    subscribeNever,
    clientTrue,
    serverFalse
  );
  const motionAllowed = useMotionAllowed();
  const afterLoad = useAfterLoad();
  const interacted = useMountGate();
  const { ref, inView, seen } = useInView({ rootMargin });
  const [phase, setPhase] = useState<"loading" | "ready" | "lost" | "error">(
    "loading"
  );

  const gateOpen =
    gate === "visible" || (gate === "idle" ? afterLoad : interacted);
  const allowedToMount = hydrated && motionAllowed && hasWebGL();
  const mounted = allowedToMount && gateOpen && seen && phase !== "error";
  const status: StageStatus =
    phase === "error" ? "error" : mounted ? phase : "idle";

  // A fresh mount must draw its first frame again before the poster hides.
  const [wasMounted, setWasMounted] = useState(mounted);
  if (mounted !== wasMounted) {
    setWasMounted(mounted);
    if (!mounted && phase !== "error") setPhase("loading");
  }

  const onStatusRef = useRef(onStatusChange);
  useEffect(() => {
    onStatusRef.current = onStatusChange;
  });
  useEffect(() => {
    onStatusRef.current?.(status);
  }, [status]);

  // "error" is final: a late event from a dead canvas (R3F's unmount-time
  // forceContextLoss, a queued first-frame callback) must not remount the scene.
  const onReady = useCallback(
    () => setPhase((p) => (p === "error" ? p : "ready")),
    []
  );
  const onContextLost = useCallback(
    () => setPhase((p) => (p === "error" ? p : "lost")),
    []
  );
  // three.js rebuilds its GPU state itself; the restore handler requests a frame.
  const onContextRestored = useCallback(
    () => setPhase((p) => (p === "error" ? p : "ready")),
    []
  );
  const onError = useCallback(() => setPhase("error"), []);

  const bridge = useMemo<StageBridge>(
    () => ({
      motionAllowed,
      active: inView,
      onReady,
      onContextLost,
      onContextRestored,
    }),
    [motionAllowed, inView, onReady, onContextLost, onContextRestored]
  );

  const showPoster = status !== "ready";
  return (
    <div
      ref={ref}
      className={className}
      style={ROOT}
      data-status={status}
      role="img"
      aria-label={label}
    >
      {mounted ? (
        <div style={LAYER}>
          <SceneBoundary onError={onError}>
            <StageBridgeContext.Provider value={bridge}>
              {children}
            </StageBridgeContext.Provider>
          </SceneBoundary>
        </div>
      ) : null}
      <div
        aria-hidden="true"
        style={{
          ...LAYER,
          pointerEvents: "none",
          opacity: showPoster ? 1 : 0,
          transition: motionAllowed
            ? `opacity ${POSTER_FADE_MS}ms ${EASE_IN_OUT}`
            : undefined,
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- static export with pre-sized posters; the LCP candidate, so no optimiser wrapper */}
        <img
          src={poster.src}
          alt={poster.alt}
          width={poster.width}
          height={poster.height}
          decoding="async"
          fetchPriority={poster.priority ? "high" : undefined}
          loading={poster.priority ? undefined : "lazy"}
          style={POSTER_IMG}
        />
      </div>
    </div>
  );
}
