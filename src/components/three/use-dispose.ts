// Ported from vaid-jewellers src/components/three/use-dispose.ts (V4). Changes: none.

"use client";

import { useEffect, useRef } from "react";

/** Anything holding GPU memory: geometries, textures, materials, render targets. */
export type Disposable = { dispose: () => void };

type Entry = Disposable | null | undefined;

/**
 * Free GPU buffers of geometries/textures a component created, at the right time:
 * when an item is REPLACED by a different one, or when the component unmounts.
 *
 * It tracks the items themselves, not the argument's identity, so passing a fresh
 * array literal each render is safe: a re-render with the same items disposes
 * nothing. (Its predecessor keyed an effect on the array, so `[a, ...b]` disposed
 * geometry that was still on screen on every re-render.)
 */
export function useDispose(...entries: Array<Entry | readonly Entry[]>): void {
  const items = entries.flat().filter((e): e is Disposable => e != null);
  const live = useRef<Set<Disposable>>(new Set());

  // After every commit: dispose whatever was held before and is not held now.
  useEffect(() => {
    const next = new Set(items);
    live.current.forEach((old) => {
      if (!next.has(old)) old.dispose();
    });
    live.current = next;
  });

  // On unmount: dispose what is still held.
  useEffect(() => {
    const held = live;
    return () => {
      held.current.forEach((item) => item.dispose());
      held.current = new Set();
    };
  }, []);
}
