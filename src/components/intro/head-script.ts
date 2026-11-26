import {
  INTRO_PATHS,
  INTRO_SEEN_KEY,
  TALL_MEDIA,
  TALL_SIZES,
  WIDE_SIZES,
  toSrcset,
} from "./constants";
import { INTRO_SHOTS } from "./shots.generated";

export type IntroHeadConfig = {
  /** Pathnames whose first load in a session plays the intro. */
  paths: readonly string[];
  /** sessionStorage key marking the intro as seen. */
  key: string;
  /** Shot 1, preloaded only when the intro plays (AVIF; the right framing). */
  preload?: {
    tallMedia: string;
    wide: { srcset: string; sizes: string };
    tall: { srcset: string; sizes: string };
  };
};

/**
 * The tiny inline `<head>` script (no imports, runs before the first paint).
 * It plays the intro only on a listed path, with no #hash, no `?qa=freeze`,
 * no reduced motion, and a sessionStorage that works and has not seen it.
 * Then it marks the session, sets `html[data-intro="play"]` (the CSS keys the
 * whole sequence on it) and preloads shot 1. If storage throws, the intro
 * does not play: it could not be remembered, so it would replay every visit.
 */
export function buildIntroHeadScript(config: IntroHeadConfig): string {
  // JSON in a <script>: "<" can never close it once escaped
  const c = JSON.stringify(config).replace(/</g, "\\u003c");
  return (
    `(function(c){try{var d=document,l=location;` +
    `if(c.paths.indexOf(l.pathname)<0||l.hash||new URLSearchParams(l.search).get("qa")==="freeze"` +
    `||matchMedia("(prefers-reduced-motion: reduce)").matches)return;` +
    `var s=sessionStorage;if(s.getItem(c.key))return;s.setItem(c.key,"1");` +
    `d.documentElement.setAttribute("data-intro","play");` +
    `var p=c.preload;if(p){var f=matchMedia(p.tallMedia).matches?p.tall:p.wide,k=d.createElement("link");` +
    `k.rel="preload";k.as="image";k.type="image/avif";k.setAttribute("imagesrcset",f.srcset);` +
    `k.setAttribute("imagesizes",f.sizes);k.setAttribute("fetchpriority","high");d.head.appendChild(k)}` +
    `}catch(e){}})(${c})`
  );
}

const first = INTRO_SHOTS[0];

/** The script layout.tsx inlines. */
export const INTRO_HEAD_SCRIPT = buildIntroHeadScript({
  paths: INTRO_PATHS,
  key: INTRO_SEEN_KEY,
  preload: first && {
    tallMedia: TALL_MEDIA,
    wide: { srcset: toSrcset(first.wide.avif), sizes: WIDE_SIZES },
    tall: { srcset: toSrcset(first.tall.avif), sizes: TALL_SIZES },
  },
});
