import { useEffect, useSyncExternalStore } from "react";

/**
 * A module a page loads only once it's about to be used: a dialog's or a
 * menu's behavior, which nothing shows on the first view. The page's own
 * code stays small (the byte budgets, ADR 0056), and the module arrives on
 * intent (a pointer over a trigger, its focus or its press), on an open, or
 * once the browser is idle, whichever comes first.
 */
export function loadOnIntent<Module>(importer: () => Promise<Module>) {
  let loaded: Module | undefined;
  let loading: Promise<Module> | undefined;
  const listeners = new Set<() => void>();

  function load(): Promise<Module> {
    loading ??= importer().then(
      (module) => {
        loaded = module;
        for (const listener of listeners) listener();
        return module;
      },
      (error: unknown) => {
        // The next intent tries again; a stale deploy reloads the app on its
        // next navigation (router.tsx).
        loading = undefined;
        throw error;
      },
    );
    return loading;
  }

  function warm() {
    load().catch((error: unknown) => console.error(error));
  }

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
  const current = () => loaded;

  /**
   * The module, once it's here. `now` loads it at once (a popup is opening);
   * otherwise it loads when the browser is idle.
   */
  function useModule(now = false): Module | undefined {
    const module = useSyncExternalStore(subscribe, current, current);
    useEffect(() => {
      if (module) return;
      if (now) {
        warm();
        return;
      }
      return whenIdle(warm);
    }, [module, now]);
    return module;
  }

  return { warm, useModule };
}

function whenIdle(run: () => void): () => void {
  if (typeof requestIdleCallback === "function") {
    const id = requestIdleCallback(run, { timeout: 4000 });
    return () => cancelIdleCallback(id);
  }
  // Safari before 18.
  const id = setTimeout(run, 1500);
  return () => clearTimeout(id);
}
