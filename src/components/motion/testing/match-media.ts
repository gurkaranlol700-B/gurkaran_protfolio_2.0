// Ported from vaid-jewellers src/test-utils/match-media.ts (V4). Changes: lives under components/motion/testing (task scope).

/**
 * jsdom has no window.matchMedia. This installs a controllable fake for tests:
 * `setMatches(query, true)` flips a query and fires its "change" listeners, the
 * way a real OS setting change would.
 */

type Listener = (event: MediaQueryListEvent) => void;

export function installMatchMedia() {
  const state = new Map<string, boolean>();
  const listeners = new Map<string, Set<Listener>>();

  const matchMedia = (query: string): MediaQueryList => {
    const set = listeners.get(query) ?? new Set<Listener>();
    listeners.set(query, set);
    return {
      get matches() {
        return state.get(query) ?? false;
      },
      media: query,
      onchange: null,
      addEventListener: (_type: string, listener: Listener) =>
        set.add(listener),
      removeEventListener: (_type: string, listener: Listener) =>
        set.delete(listener),
      addListener: (listener: Listener) => set.add(listener),
      removeListener: (listener: Listener) => set.delete(listener),
      dispatchEvent: () => true,
    } as unknown as MediaQueryList;
  };

  const original = window.matchMedia;
  window.matchMedia = matchMedia;

  return {
    setMatches(query: string, matches: boolean) {
      state.set(query, matches);
      listeners
        .get(query)
        ?.forEach((listener) =>
          listener({ matches, media: query } as MediaQueryListEvent)
        );
    },
    listenerCount(query: string) {
      return listeners.get(query)?.size ?? 0;
    },
    restore() {
      window.matchMedia = original;
    },
  };
}
