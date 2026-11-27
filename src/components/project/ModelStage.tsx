"use client";

import dynamic from "next/dynamic";
import { useCallback, useRef, useState, type KeyboardEvent } from "react";

import type { StageStatus } from "@/components/three/stage-context";
import { StageShell, type StageGate } from "@/components/three/stage-shell";
import { cx } from "@/lib/cx";

import styles from "./ModelStage.module.css";
import { turntableKeyAction } from "./ModelStageMotion";
import type { ModelStagePreset } from "./ModelStagePresets";
import type { TurntableControls } from "./ModelStageTurntable";

// three.js, R3F and the model load only when a stage actually mounts.
const ModelStageScene = dynamic(() => import("./ModelStageScene"), {
  ssr: false,
});

export type ModelStageProps = {
  preset: ModelStagePreset;
  className?: string;
  /** The poster is the page's LCP candidate: fetch it at high priority. */
  priority?: boolean;
  /**
   * When the 3D may mount (see StageShell). Default "interaction": after the
   * page has loaded and gone idle on desktop, on the first touch on phones.
   */
  gate?: StageGate;
  /** Poster capture (e2e/model-stage.spec.ts): resting pose, no input, no hint. */
  still?: boolean;
  onStatusChange?: (status: StageStatus) => void;
};

/**
 * A project's live 3D model: its poster first (and instead of 3D under reduced
 * motion, ?qa=freeze or without WebGL), then the model on a turntable. Drag it
 * to turn it; with the keyboard, focus it and use ←/→ (Home or Escape to
 * reset). The label says so once the 3D is live; until then it describes the
 * still.
 */
export function ModelStage({
  preset,
  className,
  priority = false,
  gate = "interaction",
  still = false,
  onStatusChange,
}: ModelStageProps) {
  const controlsRef = useRef<TurntableControls | null>(null);
  const [status, setStatus] = useState<StageStatus>("idle");
  const live = status === "ready" && !still;

  const handleStatus = useCallback(
    (next: StageStatus) => {
      setStatus(next);
      onStatusChange?.(next);
    },
    [onStatusChange]
  );

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!live || event.altKey || event.ctrlKey || event.metaKey) return;
    const action = turntableKeyAction(event.key);
    const controls = controlsRef.current;
    if (!action || !controls) return;
    event.preventDefault();
    if (action.type === "nudge") controls.nudge(action.delta);
    else controls.reset();
  };

  const label = live
    ? `3D model of ${preset.subject}. Drag it, or use the left and right arrow keys, to turn it.`
    : `Still render of ${preset.subject}.`;

  return (
    <div
      className={cx(styles.root, className)}
      data-model-stage={preset.slug}
      data-still={still ? "" : undefined}
    >
      <StageShell
        className={styles.stage}
        poster={{ ...preset.poster, alt: "", priority }}
        label={label}
        // An image while it is a poster; a labelled group once it is live and
        // interactive (an img role would hide that it takes input).
        role={live ? "group" : "img"}
        gate={gate}
        tabIndex={live ? 0 : undefined}
        onKeyDown={onKeyDown}
        onStatusChange={handleStatus}
      >
        <ModelStageScene
          preset={preset}
          controlsRef={controlsRef}
          still={still}
        />
      </StageShell>
      {still ? null : (
        // The label already says how to turn it; this line is for sighted users.
        <p
          className={styles.hint}
          data-visible={live ? "" : undefined}
          aria-hidden="true"
        >
          <span className={styles.pointerHint}>Drag to turn</span>
          <span className={styles.keyHint}>← → to turn · Home to reset</span>
        </p>
      )}
    </div>
  );
}
