import {
  type ComponentType,
  lazy,
  type ReactNode,
  Suspense,
  useEffect,
  useState,
} from "react";

/**
 * A component that loads when someone is about to need it, not with the page
 * (byte budgets, ADR 0056): `preload` starts the download on hover, focus or
 * press of what opens it, and `Component` renders it, waiting only if it
 * hasn't come yet. Render `Component` inside `<OnceShown>`.
 */
export function onIntent<Props extends object>(
  load: () => Promise<ComponentType<Props>>,
) {
  let loading: Promise<{ default: ComponentType<Props> }> | undefined;
  const preload = () => {
    loading ??= load().then(
      (component) => ({ default: component }),
      (error: unknown) => {
        // A failed download may work the next time.
        loading = undefined;
        throw error;
      },
    );
    return loading;
  };
  return { Component: lazy(preload), preload };
}

/**
 * Renders its children from the first time `when` is true, and keeps them
 * then, so a dialog loaded on intent can still slide out when it closes.
 * Nothing shows while they load.
 */
export function OnceShown({
  when,
  children,
}: {
  when: boolean;
  children: ReactNode;
}) {
  const [shown, setShown] = useState(when);
  if (when && !shown) {
    setShown(true);
  }
  return shown ? <Suspense fallback={null}>{children}</Suspense> : null;
}

/** The props that start loading on hover, focus or press of a trigger. */
export function intentProps(preload: () => Promise<unknown>) {
  const start = () => {
    // A failure shows when the component renders, which loads it again.
    preload().catch(() => {});
  };
  return { onPointerEnter: start, onFocus: start, onPointerDown: start };
}

/**
 * A dialog or sheet loaded on intent: it renders nothing until it first
 * opens, and stays after, so it can slide out. Same props as the dialog.
 */
export function onIntentDialog<Props extends { open: boolean }>(
  load: () => Promise<ComponentType<Props>>,
) {
  const { Component: Loaded, preload } = onIntent(load);
  function Component(props: Props) {
    return (
      <OnceShown when={props.open}>
        <Loaded {...props} />
      </OnceShown>
    );
  }
  return { Component, preload, intent: intentProps(preload) };
}

/**
 * Starts loading what a page opens later once the browser is idle after the
 * page shows, for the pages whose dialogs open from many places: they are
 * usually there before anyone reaches for them, and still not in the page's
 * first download. Give it module-level preloads, which never change.
 */
export function useIdlePreload(...preloads: (() => Promise<unknown>)[]) {
  useEffect(() => {
    const run = () => {
      for (const preload of preloads) {
        // A failure shows when the component renders, which loads it again.
        preload().catch(() => {});
      }
    };
    if (typeof requestIdleCallback === "function") {
      const id = requestIdleCallback(run, { timeout: 4000 });
      return () => cancelIdleCallback(id);
    }
    // Safari before 18.
    const id = setTimeout(run, 1500);
    return () => clearTimeout(id);
    // The preloads are module-level and never change: once per page.
  }, []);
}
