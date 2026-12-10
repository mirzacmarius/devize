import type * as React from "react";
import { lazy, Suspense, useSyncExternalStore } from "react";
import type { ExternalToast, ToasterProps } from "sonner";

// Sonner (7 kB) loads with the first toast instead of with every page:
// `toast` keeps the message, the Toaster mounts and loads (toaster.tsx), then
// shows it and every toast after it.

type Kind = "success" | "error" | "info" | "warning";
type Pending = { kind: Kind; message: React.ReactNode; data?: ExternalToast };

let show: ((toast: Pending) => void) | undefined;
const waiting: Pending[] = [];
let wanted = false;
const listeners = new Set<() => void>();

function request(toast: Pending) {
  if (show) {
    show(toast);
    return;
  }
  waiting.push(toast);
  if (!wanted) {
    wanted = true;
    for (const listener of listeners) listener();
  }
}

/** For toaster.tsx: shows the toasts that waited for it, then each new one. */
export function attachToaster(next: (toast: Pending) => void) {
  show = next;
  for (const toast of waiting.splice(0)) next(toast);
  return () => {
    if (show === next) show = undefined;
  };
}

const toast = {
  success: (message: React.ReactNode, data?: ExternalToast) =>
    request({ kind: "success", message, data }),
  error: (message: React.ReactNode, data?: ExternalToast) =>
    request({ kind: "error", message, data }),
  info: (message: React.ReactNode, data?: ExternalToast) =>
    request({ kind: "info", message, data }),
  warning: (message: React.ReactNode, data?: ExternalToast) =>
    request({ kind: "warning", message, data }),
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const isWanted = () => wanted;

const SonnerToaster = lazy(() => import("./toaster"));

// Pass the app's resolved theme (next-themes) as `theme`.
function Toaster(props: ToasterProps) {
  const needed = useSyncExternalStore(subscribe, isWanted, isWanted);
  if (!needed) return null;
  return (
    <Suspense fallback={null}>
      <SonnerToaster {...props} />
    </Suspense>
  );
}

export { Toaster, toast };
