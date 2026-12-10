import { useEffect } from "react";
import { Toaster as Sonner, type ToasterProps, toast } from "sonner";
import { AbovePopups } from "./above-popups";
import { attachToaster } from "./sonner";

/**
 * Sonner's Toaster, loaded by sonner.tsx with the first toast. Sonner
 * subscribes in its own effect, which runs before this one, so the toasts
 * that waited for it show.
 */
export default function Toaster(props: ToasterProps) {
  useEffect(
    () =>
      attachToaster(({ kind, message, data }) => {
        toast[kind](message, data);
      }),
    [],
  );
  return (
    <AbovePopups>
      <Sonner
        className="toaster group"
        toastOptions={{
          classNames: {
            toast:
              "group toast group-[.toaster]:rounded-md group-[.toaster]:border-card-border group-[.toaster]:bg-card group-[.toaster]:text-body group-[.toaster]:text-ink group-[.toaster]:shadow-overlay",
            description: "group-[.toast]:text-meta group-[.toast]:text-ink-2",
            actionButton:
              "group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
            cancelButton: "group-[.toast]:bg-secondary group-[.toast]:text-ink",
          },
        }}
        {...props}
      />
    </AbovePopups>
  );
}
