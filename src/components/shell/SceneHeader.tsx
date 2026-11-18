"use client";

import { useCallback, useRef, type ReactNode } from "react";

import { usePanelAt } from "./panel-spy";
import type { SceneTone } from "./scenes";

export type SceneHeaderProps = {
  className?: string;
  /** The scene before the first report (the server render): the hero's. */
  initial?: SceneTone;
  children: ReactNode;
};

/**
 * The sticky nav's root: a <header> that takes the colours of the scene
 * beneath its own middle, through `data-scene-colors` (tokens and text
 * colour, no background). Its children are server-rendered and pass through.
 */
export function SceneHeader({
  className,
  initial = "light",
  children,
}: SceneHeaderProps) {
  const ref = useRef<HTMLElement>(null);
  const middle = useCallback(() => {
    const box = ref.current?.getBoundingClientRect();
    return box ? box.top + box.height / 2 : 0;
  }, []);
  const hit = usePanelAt(middle);

  return (
    <header
      ref={ref}
      className={className}
      data-scene-colors={hit?.scene ?? initial}
    >
      {children}
    </header>
  );
}
