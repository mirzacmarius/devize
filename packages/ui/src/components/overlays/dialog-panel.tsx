"use client";

import {
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  Dialog as DialogRoot,
  DialogTitle,
} from "@ui-sdk/react/dialog";
import { X } from "lucide-react";
import type * as React from "react";
import { cn } from "../../utils";
import { closeAutoFocus } from "./focus";
import { keepPersistentElementsUsable } from "./persistent";

// The dialog's behavior (UI-SDK), loaded once a dialog is about to open
// (../dialog.tsx). Not imported by any page.

keepPersistentElementsUsable();

interface DialogPanelProps extends React.ComponentProps<"div"> {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  modal: boolean;
  closeLabel?: string;
  closeClassName?: string;
  onCloseAutoFocus?: (event: Event) => void;
}

const backdropClass =
  "fixed inset-0 z-50 bg-scrim backdrop-blur-[1px] transition-opacity duration-200 data-[ending-style]:duration-150 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0 motion-reduce:transition-none";

const closeClass =
  "absolute right-6 top-7 rounded-md text-ink-3 ring-offset-background transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none";

function DialogPanel({
  open,
  onOpenChange,
  modal,
  className,
  children,
  closeLabel = "Închide",
  closeClassName,
  onCloseAutoFocus,
  ...props
}: DialogPanelProps) {
  return (
    <DialogRoot
      open={open}
      onOpenChange={(next) => onOpenChange(next)}
      modal={modal}
    >
      <DialogBackdrop className={backdropClass} />
      <DialogContent
        finalFocus={
          onCloseAutoFocus && (() => closeAutoFocus(onCloseAutoFocus))
        }
        className={cn(
          // Top layer: undo the browser's popover box (inset 0, margin auto).
          "fixed inset-auto left-[50%] top-[50%] z-50 m-0 grid max-h-[calc(100dvh-24px)] w-[calc(100%-24px)] max-w-lg translate-x-[-50%] translate-y-[-50%] gap-4 overflow-y-auto rounded-xl bg-background p-6 text-ink shadow-overlay",
          "transition-[opacity,transform] duration-200 ease-out data-[ending-style]:duration-150 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 motion-reduce:transition-none",
          className,
        )}
        {...props}
      >
        {children}
        {/* On the title's line, at the content's edge. */}
        <DialogClose className={cn(closeClass, closeClassName)}>
          <X className="h-4 w-4" aria-hidden />
          <span className="sr-only">{closeLabel}</span>
        </DialogClose>
      </DialogContent>
    </DialogRoot>
  );
}

export {
  DialogClose,
  DialogDescription,
  DialogPanel,
  type DialogPanelProps,
  DialogTitle,
};
