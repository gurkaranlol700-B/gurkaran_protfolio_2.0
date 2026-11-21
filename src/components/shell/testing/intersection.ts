import { vi } from "vitest";

/**
 * jsdom has no IntersectionObserver. This installs a controllable fake:
 * `cross(["about"])` reports exactly those elements (by id) as crossing the
 * newest observer's root band, and every other observed one as not.
 */
export type FakeObserver = {
  callback: IntersectionObserverCallback;
  options?: IntersectionObserverInit;
  targets: Element[];
  disconnected: boolean;
};

export function installIntersectionObserver() {
  const observers: FakeObserver[] = [];
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      record: FakeObserver;
      constructor(
        callback: IntersectionObserverCallback,
        options?: IntersectionObserverInit
      ) {
        this.record = { callback, options, targets: [], disconnected: false };
        observers.push(this.record);
      }
      observe(target: Element) {
        this.record.targets.push(target);
      }
      unobserve() {}
      disconnect() {
        this.record.disconnected = true;
      }
      takeRecords() {
        return [];
      }
    }
  );

  const live = () => observers.filter((o) => !o.disconnected).at(-1)!;

  return {
    observers,
    live,
    /** Report these ids as crossing the band, all others as not. */
    cross(ids: readonly string[]) {
      const observer = live();
      observer.callback(
        observer.targets.map(
          (target) =>
            ({
              target,
              isIntersecting: ids.includes(target.id),
            }) as IntersectionObserverEntry
        ),
        {} as IntersectionObserver
      );
    },
  };
}
