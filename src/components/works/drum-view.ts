"use client";

/**
 * The drum's DOM side: measures the faces, then writes the transforms that
 * drum-math.ts computes. React renders the elements once; every frame of a
 * fold, turn or drag goes through `render`, straight to `style`, so nothing
 * re-renders while the drum moves.
 *
 *   viewport  [data-drum-viewport]  perspective only (not preserve-3d)
 *   assembly  [data-drum-assembly]  the ONE preserve-3d parent: the ring and
 *                                   the drum both live in it. Never give it
 *                                   opacity, overflow, clip-path or filter
 *                                   (Safari flattens the 3D); faces fade.
 *   face      [data-face-index=i]   a real <a>; faces turned past +-90 deg
 *                                   get visibility:hidden + inert.
 */

import {
  containerTransform,
  drumLayout,
  faceAngle,
  faceOpacity,
  faceTransform,
  foldedContainerPose,
  foldedFacePose,
  indexAt,
  isFacing,
  releaseVelocity,
  ringDepthFor,
  ringRadiusFor,
  type DrumLayout,
  type DrumState,
  type FoldGeometry,
  type Sample,
} from "./drum-math";

/** The gap between neighbouring cards, as a share of a card's height. */
const GAP_RATIO = 0.08;
/** Perspective distance, in card heights. */
const PERSPECTIVE_RATIO = 4.6;
/** Share of the viewport the ring may fill. */
const RING_FILL = 0.74;

export type DrumViewOptions = {
  count: number;
  /** The home scene: faces start on the ring. */
  ring: boolean;
  /** Bound the rotation to 0..N-1 even when the drum could wrap. */
  noWrap?: boolean;
};

export class DrumView {
  geometry: FoldGeometry;
  /** px of drag per card. */
  stepPx = 120;
  private facing = new WeakMap<HTMLElement, boolean>();

  constructor(
    private readonly viewport: HTMLElement,
    private readonly assembly: HTMLElement,
    private readonly options: DrumViewOptions
  ) {
    this.geometry = {
      layout: drumLayout(options.count, 1, 0),
      ringRadius: 0,
      ringDepth: 0,
    };
  }

  get layout(): DrumLayout {
    return this.geometry.layout;
  }

  /** Read the face size and the viewport, and rebuild the geometry. */
  measure(): void {
    const face = this.assembly.querySelector<HTMLElement>("[data-face-index]");
    const h = Math.max(1, face?.offsetHeight ?? 1);
    const w = Math.max(1, face?.offsetWidth ?? 1);
    const gap = Math.round(h * GAP_RATIO);
    const layout = drumLayout(this.options.count, h, gap);
    if (this.options.noWrap) layout.wrap = false;
    const perspective = Math.round(h * PERSPECTIVE_RATIO);
    this.viewport.style.perspective = `${perspective}px`;
    this.stepPx = Math.max(60, Math.round(h * 0.55));

    let ringRadius = 0;
    let ringDepth = 0;
    if (this.options.ring) {
      ringRadius = ringRadiusFor(w, gap);
      const tall = 2 * ringRadius + h;
      const wide = 2 * ringRadius * Math.sin(Math.PI / 3) + w;
      ringDepth = Math.max(
        ringDepthFor(perspective, tall, this.viewport.clientHeight * RING_FILL),
        ringDepthFor(perspective, wide, this.viewport.clientWidth * RING_FILL)
      );
    }
    this.geometry = { layout, ringRadius, ringDepth };
  }

  /** Write every rendered face's transform, fade and facing for `state`. */
  render({ fold, rotation }: DrumState): void {
    const geometry = this.geometry;
    const container = foldedContainerPose(geometry, rotation, fold);
    this.assembly.style.transform = containerTransform(container);
    const settled =
      fold >= 1 && Math.abs(rotation - Math.round(rotation)) < 1e-3;
    const front = indexAt(geometry.layout, rotation);

    let lostFocus = false;
    for (const face of this.faces()) {
      const index = Number(face.dataset.faceIndex);
      const pose = foldedFacePose(geometry, index, rotation, fold);
      face.style.transform = faceTransform(pose);
      const angle = faceAngle(geometry, index, rotation, fold);
      const facing = isFacing(angle);
      if (this.facing.get(face) !== facing) {
        this.facing.set(face, facing);
        face.style.visibility = facing ? "" : "hidden";
        face.inert = !facing;
        if (!facing && face.contains(document.activeElement)) lostFocus = true;
      }
      face.style.opacity = facing ? String(faceOpacity(angle)) : "0";
      if (settled && index === front) face.dataset.front = "";
      else delete face.dataset.front;
    }
    this.assembly.dataset.placed = "";
    // A focused card turning away goes inert, which would drop focus to
    // <body>: hand it to the card at the front instead.
    if (lostFocus) focusFace(this.assembly, front);
  }

  private faces(): HTMLElement[] {
    return Array.from(
      this.assembly.querySelectorAll<HTMLElement>("[data-face-index]")
    );
  }
}

/** Is this face the front card, at rest (drum-view.ts marks it)? */
export function isSettledFront(face: HTMLElement): boolean {
  return face.dataset.front !== undefined;
}

/** Focus card `index` without scrolling; once it is rendered, if not yet. */
let focusing = false;

/**
 * True while focusFace moves focus itself: a face's focus handler must not
 * treat that as the visitor choosing the card.
 */
export function isDrumFocusing(): boolean {
  return focusing;
}

/**
 * Focus card `index` without scrolling. A card that is not rendered yet,
 * or still turned away (inert), is focused as soon as it faces the viewer
 * (tried each frame for up to a second).
 */
let focusRequest = 0;

export function focusFace(assembly: HTMLElement, index: number): void {
  // a newer request (the next key press) replaces one still waiting
  const request = ++focusRequest;
  let frames = 60;
  const attempt = () => {
    if (request !== focusRequest) return;
    const face = assembly.querySelector<HTMLElement>(
      `[data-face-index="${index}"]`
    );
    if (face && !face.inert) {
      focusing = true;
      try {
        face.focus({ preventScroll: true });
      } finally {
        focusing = false;
      }
      return;
    }
    if (--frames > 0 && assembly.isConnected) requestAnimationFrame(attempt);
  };
  attempt();
}

/* --- drag ----------------------------------------------------------------- */

export type DragHandlers = {
  /** A press became a drag (moved past the slop). */
  onStart(): void;
  /** Total vertical travel since the press, px. */
  onMove(deltaY: number): void;
  /** Released: travel and release velocity (px/s). */
  onEnd(deltaY: number, velocity: number): void;
};

/** Travel (px) before a press counts as a drag rather than a click. */
export const DRAG_SLOP = 6;

export type DragOptions = {
  /**
   * Leave touch and pen to the browser: the page scrolls natively under
   * them (the element then sets `touch-action: pan-y`), so only a mouse
   * drags. The home pin needs this: the scroll position IS its state, and
   * a finger that cannot scroll is trapped in the pin.
   */
  nativeTouch?: boolean;
};

/**
 * Vertical drag on `element` with pointer events (mouse, pen, touch), with
 * velocity sampled over the last 100 ms. A press that moved past the slop
 * swallows the click that follows it, so dragging a card never opens it.
 * Returns the teardown.
 */
export function attachDrag(
  element: HTMLElement,
  handlers: DragHandlers,
  { nativeTouch = false }: DragOptions = {}
): () => void {
  let pointer: number | null = null;
  let startY = 0;
  let dragging = false;
  let samples: Sample[] = [];
  let swallowClick = false;

  const onDown = (event: PointerEvent) => {
    if (
      pointer !== null ||
      (event.pointerType === "mouse" && event.button !== 0) ||
      (nativeTouch && event.pointerType !== "mouse")
    )
      return;
    pointer = event.pointerId;
    startY = event.clientY;
    dragging = false;
    swallowClick = false;
    samples = [{ t: event.timeStamp, y: event.clientY }];
  };

  const onMove = (event: PointerEvent) => {
    if (event.pointerId !== pointer) return;
    const delta = event.clientY - startY;
    samples.push({ t: event.timeStamp, y: event.clientY });
    if (samples.length > 12) samples.shift();
    if (!dragging) {
      if (Math.abs(delta) < DRAG_SLOP) return;
      dragging = true;
      try {
        element.setPointerCapture(event.pointerId);
      } catch {
        // the pointer is already gone
      }
      element.dataset.dragging = "";
      handlers.onStart();
    }
    event.preventDefault();
    handlers.onMove(delta);
  };

  const onUp = (event: PointerEvent) => {
    if (event.pointerId !== pointer) return;
    pointer = null;
    if (!dragging) return;
    dragging = false;
    swallowClick = true;
    delete element.dataset.dragging;
    samples.push({ t: event.timeStamp, y: event.clientY });
    handlers.onEnd(event.clientY - startY, releaseVelocity(samples));
    // a click only follows pointerup straight away; forget it after that
    setTimeout(() => {
      swallowClick = false;
    }, 0);
  };

  const onClick = (event: MouseEvent) => {
    if (!swallowClick) return;
    swallowClick = false;
    event.preventDefault();
    event.stopPropagation();
  };

  // a native image / link drag would steal the pointer
  const onDragStart = (event: DragEvent) => event.preventDefault();

  element.addEventListener("pointerdown", onDown);
  element.addEventListener("pointermove", onMove);
  element.addEventListener("pointerup", onUp);
  element.addEventListener("pointercancel", onUp);
  element.addEventListener("click", onClick, true);
  element.addEventListener("dragstart", onDragStart);
  return () => {
    element.removeEventListener("pointerdown", onDown);
    element.removeEventListener("pointermove", onMove);
    element.removeEventListener("pointerup", onUp);
    element.removeEventListener("pointercancel", onUp);
    element.removeEventListener("click", onClick, true);
    element.removeEventListener("dragstart", onDragStart);
    delete element.dataset.dragging;
  };
}
