"use client";

import dynamic from "next/dynamic";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";

import type { StageStatus } from "@/components/three/stage-context";
import { StageShell, type StagePoster } from "@/components/three/stage-shell";

import { NUDGE_RAD, RobotDriver, formatYaw } from "./robot-motion";
import styles from "./robot-stage.module.css";

// three.js, R3F and the GLB load only when StageShell mounts its children.
const RobotCanvas = dynamic(() => import("./RobotCanvas"), { ssr: false });

/**
 * Rendered from the live scene at rest by e2e/hero-poster.spec.ts
 * (PORTFOLIO_CAPTURE_POSTERS=1). Decorative: the stage itself carries the label.
 *
 * `priority`: wherever the poster covers more of the screen than a headline
 * line (most widths), Chrome scores it as the page's largest contentful
 * paint, revealed or not, so it is fetched eagerly at high priority rather
 * than lazily (see the Task 7 report).
 */
export const ROBOT_POSTER: StagePoster = {
  src: "/media/hero/robot-poster.webp",
  alt: "",
  width: 1200,
  height: 1500,
  priority: true,
};

export const ROBOT_LABEL = "AI01, a 3D robot built for this site";
export const ROBOT_KEYS_HINT =
  "Use left and right arrow keys to turn the robot.";

/** Where the eyes sit in the stage, as a share of its height from the top. */
const EYES_Y = 0.1;

type Drag = { id: number; x: number; t: number };

/**
 * The hero robot's stage: the poster first (it is the server render), the
 * live 3D once the mount gate opens (idle on desktop, first touch on phones),
 * poster only under reduced motion or ?qa=freeze.
 *
 * Input, once the 3D is on screen:
 * - a mouse or pen anywhere over the hero: the body follows its x, the head
 *   looks at it;
 * - drag (pointer capture, `touch-action: pan-y` so phones still scroll);
 * - keyboard: the stage is focusable; ←/→ turn it, Home sends it back.
 *
 * The stage mirrors its state for tests and QA: `data-yaw` (body yaw, two
 * decimals), `data-rendering` ("moving" | "idle" | "paused", see
 * robot-motion.ts) and `data-frames` (frames drawn).
 */
export function RobotStage() {
  const [driver] = useState(() => new RobotDriver());
  const [status, setStatus] = useState<StageStatus>("idle");
  const live = status === "ready";
  const stageId = useId();
  const hintId = useId();
  const drag = useRef<Drag | null>(null);

  // Mirror the driver into the root's data attributes (no re-render per frame).
  useEffect(() => {
    const stage = document.getElementById(stageId);
    if (!stage) return;
    driver.observe(({ yaw, mode, frames }) => {
      stage.dataset.yaw = formatYaw(yaw);
      stage.dataset.rendering = mode;
      stage.dataset.frames = String(frames);
    });
    return () => driver.observe(null);
  }, [driver, stageId]);

  // A mouse or pen over the page: follow its x across the hero, look at it.
  useEffect(() => {
    if (!live) return;
    const stage = document.getElementById(stageId);
    if (!stage) return;
    const hero = stage.closest<HTMLElement>("[data-hero]") ?? stage;
    const onMove = (event: globalThis.PointerEvent) => {
      if (event.pointerType === "touch") return;
      const area = hero.getBoundingClientRect();
      const box = stage.getBoundingClientRect();
      if (area.width === 0 || area.height === 0) return;
      driver.look((event.clientX - area.left) / area.width - 0.5, {
        x: (event.clientX - (box.left + box.width / 2)) / (area.width / 2),
        y:
          (event.clientY - (box.top + box.height * EYES_Y)) / (area.height / 2),
      });
    };
    // Leaving the window (no element to go to): face forward again.
    const onOut = (event: globalThis.PointerEvent) => {
      if (event.pointerType !== "touch" && !event.relatedTarget)
        driver.lookAway();
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerout", onOut, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerout", onOut);
    };
  }, [live, driver, stageId]);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!live || !driver.attached || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.dataset.dragging = "";
    drag.current = {
      id: event.pointerId,
      x: event.clientX,
      t: event.timeStamp,
    };
    driver.grab(performance.now());
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const held = drag.current;
    if (!held || held.id !== event.pointerId) return;
    driver.drag(
      event.clientX - held.x,
      event.timeStamp - held.t,
      performance.now()
    );
    held.x = event.clientX;
    held.t = event.timeStamp;
  };

  const onPointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    const held = drag.current;
    if (!held || held.id !== event.pointerId) return;
    drag.current = null;
    delete event.currentTarget.dataset.dragging;
    driver.release(performance.now());
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!live || !driver.attached) return;
    const now = performance.now();
    if (event.key === "ArrowLeft") driver.nudge(-NUDGE_RAD, now);
    else if (event.key === "ArrowRight") driver.nudge(NUDGE_RAD, now);
    else if (event.key === "Home") driver.reset();
    else return;
    event.preventDefault();
  };

  return (
    <>
      <StageShell
        id={stageId}
        className={styles.stage}
        poster={ROBOT_POSTER}
        label={ROBOT_LABEL}
        gate="interaction"
        onStatusChange={setStatus}
        tabIndex={live ? 0 : undefined}
        aria-describedby={live ? hintId : undefined}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onLostPointerCapture={onPointerEnd}
        data-robot-stage=""
        data-yaw="0.00"
        data-rendering="paused"
        data-frames="0"
      >
        <RobotCanvas driver={driver} />
      </StageShell>
      <span id={hintId} hidden>
        {ROBOT_KEYS_HINT}
      </span>
    </>
  );
}
