import { describe, expect, it } from "vitest";

import {
  createPerformanceSampler,
  type PerformanceSampler,
  type PerformanceSignal,
} from "./performance-sampler";

/** Feed frames every `stepMs` from `from` for `durationMs`; returns the signals and the end time. */
function feed(
  sampler: PerformanceSampler,
  from: number,
  durationMs: number,
  stepMs: number,
  measuring = true
) {
  const signals: PerformanceSignal[] = [];
  let t = from;
  for (; t <= from + durationMs; t += stepMs)
    signals.push(...sampler.frame(t, measuring));
  return { signals, end: t };
}

const FPS60 = 1000 / 60;

describe("createPerformanceSampler", () => {
  it("inclines after ten fast windows (60 fps on a 60 Hz screen)", () => {
    const sampler = createPerformanceSampler();
    expect(feed(sampler, 0, 3000, FPS60).signals).toEqual(["incline"]);
  });

  it("declines after ten slow windows (20 fps)", () => {
    const sampler = createPerformanceSampler();
    expect(feed(sampler, 0, 3200, 50).signals).toEqual(["decline"]);
  });

  it("needs 100 fps to incline once it has seen a >100 Hz refresh rate", () => {
    const sampler = createPerformanceSampler();
    // 120 fps establishes the refresh rate and inclines...
    const fast = feed(sampler, 0, 3000, 1000 / 120);
    expect(fast.signals).toEqual(["incline"]);
    // ...after which 64 fps sits between the 60/100 bounds: no change.
    expect(feed(sampler, fast.end, 3000, FPS60).signals).toEqual([]);
  });

  it("ignores every frame drawn while not measuring (demand-mode bursts and gaps)", () => {
    const sampler = createPerformanceSampler();
    const signals: PerformanceSignal[] = [];
    // A frame every 400 ms for 20 s would read as 2.5 fps if it were measured.
    for (let t = 0; t < 20_000; t += 400)
      signals.push(...sampler.frame(t, false));
    expect(signals).toEqual([]);
  });

  it("would misread demand-mode gaps as a slow GPU if they were measured (why `measuring` exists)", () => {
    const sampler = createPerformanceSampler();
    const signals: PerformanceSignal[] = [];
    // 100 ms bursts at 60 fps, 1 s apart, all (wrongly) measured.
    for (let burst = 0; burst < 30; burst += 1) {
      const start = burst * 1100;
      signals.push(...feed(sampler, start, 100, FPS60).signals);
    }
    expect(signals).toContain("decline");
  });

  it("discards a partial window when measuring stops on a frame, so the gap never counts", () => {
    const sampler = createPerformanceSampler();
    const signals: PerformanceSignal[] = [];
    for (let burst = 0; burst < 30; burst += 1) {
      const start = burst * 1100;
      signals.push(...feed(sampler, start, 100, FPS60).signals);
      // the scene settles: one last frame drawn with measuring off
      signals.push(...sampler.frame(start + 120, false));
    }
    expect(signals).toEqual([]);
  });

  it("discards a partial window on discardWindow(), for a measure flip with no frame in between", () => {
    const sampler = createPerformanceSampler();
    const signals: PerformanceSignal[] = [];
    for (let burst = 0; burst < 30; burst += 1) {
      const start = burst * 1100;
      signals.push(...feed(sampler, start, 100, FPS60).signals);
      sampler.discardWindow();
    }
    expect(signals).toEqual([]);
  });

  it("keeps completed windows across measuring pauses: short animations still add up", () => {
    const sampler = createPerformanceSampler();
    const signals: PerformanceSignal[] = [];
    // ten 300 ms bursts at 20 fps: each completes one window before pausing.
    for (let burst = 0; burst < 10; burst += 1) {
      const start = burst * 2000;
      signals.push(...feed(sampler, start, 300, 50).signals);
      sampler.discardWindow();
    }
    expect(signals).toEqual(["decline"]);
  });

  it("falls back after more than `flipflops` changes, then stops sampling", () => {
    const sampler = createPerformanceSampler({ flipflops: 1 });
    const slow = feed(sampler, 0, 3200, 50);
    expect(slow.signals).toEqual(["decline"]);
    const fast = feed(sampler, slow.end, 3000, FPS60);
    expect(fast.signals).toEqual(["incline", "fallback"]);
    expect(feed(sampler, fast.end, 5000, 50).signals).toEqual([]);
  });
});
