"use client";

import type { MouseEvent, Ref } from "react";

import { Tag } from "@/components/hud";
import { coverImage } from "@/components/project/cover";
import { cx } from "@/lib/cx";

import { projectHref, type ProjectCardData } from "./ProjectCard.data";
import styles from "./drum.module.css";

export type DrumFacesProps = {
  cards: readonly ProjectCardData[];
  /** The cards to render (all of them, or the +-3 window above 12). */
  indices: readonly number[];
  viewportRef: Ref<HTMLDivElement>;
  assemblyRef: Ref<HTMLDivElement>;
  /** The face link was clicked: a neighbour turns to the front, the front opens. */
  onFaceClick(index: number, event: MouseEvent<HTMLAnchorElement>): void;
  /** Keyboard focus reached a face. */
  onFaceFocus(index: number): void;
  /** `sizes` for the cover images at this drum's face width. */
  sizes: string;
  /** Touch scrolls the page natively over the drum (the home pin). */
  touchScroll?: boolean;
  className?: string;
};

/**
 * The drum's 3D markup: a perspective viewport around ONE preserve-3d
 * assembly holding the faces. Each face is a real link to its project
 * (focus, crawlable, crisp text at the front); drum-view.ts writes every
 * transform. The covers load eagerly at low priority: they sit in a pinned
 * or full-screen stage, so lazy loading would only pop them in mid-turn.
 */
export function DrumFaces({
  cards,
  indices,
  viewportRef,
  assemblyRef,
  onFaceClick,
  onFaceFocus,
  sizes,
  touchScroll = false,
  className,
}: DrumFacesProps) {
  return (
    <div
      ref={viewportRef}
      className={cx(styles.viewport, className)}
      data-drum-viewport=""
      data-touch-scroll={touchScroll ? "" : undefined}
    >
      <div ref={assemblyRef} className={styles.assembly} data-drum-assembly="">
        {indices.map((index) => {
          const card = cards[index];
          const image = coverImage(card, [640, 960]);
          return (
            <a
              key={card.slug}
              href={projectHref(card.slug)}
              className={styles.face}
              data-face-index={index}
              draggable={false}
              onClick={(event) => onFaceClick(index, event)}
              onFocus={() => onFaceFocus(index)}
            >
              <picture className={styles.cover}>
                {image.avifSrcSet ? (
                  <source
                    type="image/avif"
                    srcSet={image.avifSrcSet}
                    sizes={sizes}
                  />
                ) : null}
                <img
                  src={image.src}
                  srcSet={image.srcSet}
                  sizes={image.srcSet ? sizes : undefined}
                  width={image.w}
                  height={image.h}
                  alt=""
                  decoding="async"
                  loading="eager"
                  fetchPriority="low"
                  draggable={false}
                />
              </picture>
              <span className={styles.faceTag} aria-hidden="true">
                <Tag label={card.tag} />
              </span>
              <span className="sr-only">{card.title}</span>
            </a>
          );
        })}
      </div>
    </div>
  );
}
