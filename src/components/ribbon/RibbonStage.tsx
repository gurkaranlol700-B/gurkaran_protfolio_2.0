"use client";

import { type ReactNode } from "react";

import { cx } from "@/lib/cx";

import type { RibbonItem } from "./ribbon-items";
import styles from "./ribbon.module.css";

export type RibbonStageProps = {
  className?: string;
  items: readonly RibbonItem[];
  /** The scene's heading (server-rendered). */
  head: ReactNode;
  /** The server-rendered row of cards (the `<ol data-ribbon-track>`). */
  children: ReactNode;
};

/*
 * The Selected-work scene's island. The server renders the static row; this
 * only enhances it (see ribbon.module.css for the layouts).
 */
export function RibbonStage({ className, head, children }: RibbonStageProps) {
  return (
    <div className={cx(styles.stage, className)} data-ribbon-stage="">
      {head}
      <div className={styles.area}>
        <div className={styles.band} data-ribbon-band="">
          {children}
        </div>
      </div>
    </div>
  );
}
