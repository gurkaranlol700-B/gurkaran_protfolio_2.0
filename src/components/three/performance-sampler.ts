export type PerformanceSignal = "incline" | "decline" | "fallback";

export type PerformanceSampler = {
  /**
   * Report a rendered frame at `now` (ms). Frames drawn while `measuring` is
   * false are not sampled, and they also discard the window in progress.
   * Returns the decisions this frame completed, in order (usually none).
   */
  frame: (now: number, measuring: boolean) => PerformanceSignal[];
  /** Drop the window in progress (measuring switched on or off between frames). */
  discardWindow: () => void;
};

export type PerformanceSamplerOptions = {
  /** Windows per decision. Default 10. */
  iterations?: number;
  /** Window length, ms. Default 250. */
  ms?: number;
  /** Share of windows that must agree before a decision. Default 0.75. */
  threshold?: number;
  /** After more than this many decisions, fall back and stop. Default Infinity. */
  flipflops?: number;
  /** [lower, upper] fps bounds for the highest fps seen. */
  bounds?: (refreshrate: number) => [number, number];
};

const defaultBounds = (refreshrate: number): [number, number] =>
  refreshrate > 100 ? [60, 100] : [40, 60];

/**
 * Frame-rate sampling for adaptive quality: the algorithm of drei's
 * <PerformanceMonitor> (v10, same defaults), with a gate. drei samples every
 * frame, so with frameloop="demand" the gaps between bursts of frames read as
 * a slow GPU. Here only frames drawn while `measuring` (the scene is animating
 * continuously) count, and the window in progress is dropped whenever
 * measuring stops, so a gap can never end up inside a sample. Completed
 * windows are kept, so several short animations add up to a decision.
 *
 * Pure bookkeeping, no React and no three.js.
 */
export function createPerformanceSampler({
  iterations = 10,
  ms = 250,
  threshold = 0.75,
  flipflops = Infinity,
  bounds = defaultBounds,
}: PerformanceSamplerOptions = {}): PerformanceSampler {
  let frames: number[] = [];
  let averages: number[] = [];
  let refreshrate = 0;
  let flipped = 0;
  let fallback = false;

  return {
    discardWindow() {
      frames = [];
    },
    frame(now, measuring) {
      if (fallback) return [];
      if (!measuring) {
        frames = [];
        return [];
      }
      frames.push(now);
      const msPassed = frames[frames.length - 1] - frames[0];
      if (msPassed < ms) return [];

      const fps = Math.round((frames.length / msPassed) * 1000);
      refreshrate = Math.max(refreshrate, fps);
      averages.push(fps);
      frames = [];
      if (averages.length < iterations) return [];

      const [lower, upper] = bounds(refreshrate);
      const needed = iterations * threshold;
      const signals: PerformanceSignal[] = [];
      if (averages.filter((v) => v >= upper).length > needed) {
        flipped += 1;
        signals.push("incline");
      }
      if (averages.filter((v) => v < lower).length > needed) {
        flipped += 1;
        signals.push("decline");
      }
      if (flipped > flipflops) {
        fallback = true;
        signals.push("fallback");
      }
      averages = [];
      return signals;
    },
  };
}
