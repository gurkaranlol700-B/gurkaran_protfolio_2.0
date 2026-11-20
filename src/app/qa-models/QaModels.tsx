"use client";

import { useSyncExternalStore } from "react";

import { ModelStage } from "@/components/project/ModelStage";
import {
  MODEL_STAGE_SLUGS,
  MODEL_STAGES,
  modelStageFor,
} from "@/components/project/ModelStagePresets";

import styles from "./page.module.css";

const subscribe = () => () => {};
const readCapture = () =>
  new URLSearchParams(window.location.search).get("capture");
const serverNone = () => null;

/**
 * All four stages; with `?capture=<slug>`, that one stage alone in an
 * 800x600 box on a transparent page, held in its resting pose, for
 * e2e/model-stage.spec.ts to screenshot into its poster.
 */
export function QaModels() {
  const capture = useSyncExternalStore(subscribe, readCapture, serverNone);
  const captured = capture ? modelStageFor(capture) : null;

  if (captured) {
    return (
      <main className={styles.capture} data-capture={captured.slug}>
        {/* Transparent page, so the screenshot keeps the canvas alpha. */}
        <style>{"html,body{background:transparent!important}"}</style>
        <h1 className={styles.srOnly}>{`Poster capture: ${captured.slug}`}</h1>
        <ModelStage preset={captured} still gate="visible" />
      </main>
    );
  }

  return (
    <main className={styles.page}>
      <h1 className={styles.title}>Model stages</h1>
      <p className={styles.note}>
        QA only (not indexed). Each stage shows its poster, then the live model.
      </p>
      <div className={styles.grid}>
        {MODEL_STAGE_SLUGS.map((slug, i) => (
          <section
            key={slug}
            className={styles.cell}
            aria-labelledby={`qa-${slug}`}
          >
            <h2 id={`qa-${slug}`} className={styles.heading}>
              {slug}
            </h2>
            <ModelStage preset={MODEL_STAGES[slug]} priority={i === 0} />
          </section>
        ))}
      </div>
    </main>
  );
}
