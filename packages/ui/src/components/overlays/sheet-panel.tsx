"use client";

import {
  DrawerBackdrop,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  Drawer as DrawerRoot,
  DrawerTitle,
} from "@ui-sdk/react/drawer";
import { X } from "lucide-react";
import type * as React from "react";
import { cn } from "../../utils";
import { closeAutoFocus } from "./focus";
import { keepPersistentElementsUsable } from "./persistent";

// The sheet's behavior (UI-SDK's drawer: it follows a finger and a swipe
// toward its edge closes it), loaded once a sheet is about to open
// (../sheet.tsx). Not imported by any page.

keepPersistentElementsUsable();

type SheetSide = "top" | "bottom" | "left" | "right";

interface SheetPanelProps extends React.ComponentProps<"div"> {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  modal: boolean;
  side: SheetSide;
  closeLabel?: string;
  closeClassName?: string;
  onCloseAutoFocus?: (event: Event) => void;
}

// The drawer places the sheet at its edge and slides it with `translate`, so
// these give it only a size, a surface and corners.
const sideClass: Record<SheetSide, string> = {
  top: "w-full",
  bottom: "w-full rounded-t-xl",
  // The mobile sidebar drawer (under 768px) opens from the left.
  left: "h-full w-[85%] max-w-[320px] sm:max-w-sm",
  right:
    "h-full w-[92%] sm:m-2 sm:h-[calc(100%-16px)] sm:max-w-md sm:rounded-2xl",
};

const closeClass =
  "absolute right-6 top-7 rounded-md text-ink-3 ring-offset-background transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none";

function SheetPanel({
  open,
  onOpenChange,
  modal,
  side,
  className,
  children,
  closeLabel = "Închide",
  closeClassName,
  onCloseAutoFocus,
  ...props
}: SheetPanelProps) {
  return (
    <DrawerRoot
      open={open}
      onOpenChange={(next) => onOpenChange(next)}
      modal={modal}
      side={side}
    >
      <DrawerBackdrop className="fixed inset-0 z-50 bg-scrim backdrop-blur-[1px]" />
      <DrawerContent
        finalFocus={
          onCloseAutoFocus && (() => closeAutoFocus(onCloseAutoFocus))
        }
        className={cn(
          "relative z-50 flex flex-col gap-4 bg-panel p-6 text-ink shadow-overlay",
          sideClass[side],
          className,
        )}
        {...props}
      >
        {children}
        {/* On the title's line, at the content's edge. */}
        <DrawerClose className={cn(closeClass, closeClassName)}>
          <X className="h-4 w-4" aria-hidden />
          <span className="sr-only">{closeLabel}</span>
        </DrawerClose>
      </DrawerContent>
    </DrawerRoot>
  );
}

export {
  DrawerClose as SheetClose,
  DrawerDescription as SheetDescription,
  DrawerTitle as SheetTitle,
  SheetPanel,
  type SheetPanelProps,
  type SheetSide,
};
