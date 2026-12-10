"use client";

import * as React from "react";
import { cn } from "../utils";
import { loadOnIntent } from "../utils/load-on-intent";
import { Slot } from "../utils/slot";
import type { SheetSide } from "./overlays/sheet-panel";

// A panel that slides in from an edge of the screen. Its behavior is UI-SDK's
// drawer, which a page loads only when a sheet opens, or once the browser is
// idle (overlays/sheet-panel.tsx): the parts here hold the open state and the
// layout, and stay out of the page's first download.
const panels = loadOnIntent(() => import("./overlays/sheet-panel"));

interface SheetState {
  open: boolean;
  setOpen: (open: boolean) => void;
  modal: boolean;
}

const SheetContext = React.createContext<SheetState | null>(null);

function useSheet(part: string): SheetState {
  const sheet = React.useContext(SheetContext);
  if (!sheet) throw new Error(`${part} must be inside a Sheet`);
  return sheet;
}

interface SheetProps {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  // Whether the rest of the page is inert while it's open.
  modal?: boolean;
  children?: React.ReactNode;
}

function Sheet({
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  modal = true,
  children,
}: SheetProps) {
  const [uncontrolled, setUncontrolled] = React.useState(defaultOpen);
  const open = openProp ?? uncontrolled;
  const setOpen = (next: boolean) => {
    setUncontrolled(next);
    onOpenChange?.(next);
  };
  return (
    <SheetContext value={{ open, setOpen, modal }}>{children}</SheetContext>
  );
}

interface SheetTriggerProps extends React.ComponentProps<"button"> {
  asChild?: boolean;
}

// A button that opens the sheet. The focus comes back to it on close.
function SheetTrigger({
  asChild,
  onClick,
  onFocus,
  onPointerEnter,
  ...props
}: SheetTriggerProps) {
  const sheet = useSheet("SheetTrigger");
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      type={asChild ? undefined : "button"}
      aria-haspopup="dialog"
      aria-expanded={sheet.open}
      data-state={sheet.open ? "open" : "closed"}
      {...props}
      onPointerEnter={(event: React.PointerEvent<HTMLButtonElement>) => {
        onPointerEnter?.(event);
        panels.warm();
      }}
      onFocus={(event: React.FocusEvent<HTMLButtonElement>) => {
        onFocus?.(event);
        panels.warm();
      }}
      onClick={(event: React.MouseEvent<HTMLButtonElement>) => {
        onClick?.(event);
        if (!event.defaultPrevented) sheet.setOpen(!sheet.open);
      }}
    />
  );
}

interface SheetContentProps extends React.ComponentProps<"div"> {
  side?: SheetSide;
  // The close button's name for screen readers, from the app's locale.
  closeLabel?: string;
  // For content without the usual padding, whose title isn't where it expects.
  closeClassName?: string;
  // Runs as the sheet closes; cancel the event after moving the focus
  // yourself, and the focus stays there.
  onCloseAutoFocus?: (event: Event) => void;
}

function SheetContent({ side = "right", ...props }: SheetContentProps) {
  const sheet = useSheet("SheetContent");
  const Panel = panels.useModule(sheet.open)?.SheetPanel;
  // Mounted from the first open on, so it can slide out and return the focus
  // when it closes.
  const [opened, setOpened] = React.useState(sheet.open);
  if (sheet.open && !opened) setOpened(true);
  if (!Panel || !opened) return null;
  return (
    <Panel
      {...props}
      side={side}
      open={sheet.open}
      onOpenChange={sheet.setOpen}
      modal={sheet.modal}
    />
  );
}

function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div className={cn("flex flex-col gap-1 pr-8", className)} {...props} />
  );
}

function SheetFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "mt-auto flex flex-col-reverse gap-3 sm:flex-row sm:justify-end",
        className,
      )}
      {...props}
    />
  );
}

// Names the sheet. Inside SheetContent.
function SheetTitle({ className, ...props }: React.ComponentProps<"h2">) {
  const Title = panels.useModule()?.SheetTitle;
  if (!Title) return null;
  return (
    <Title className={cn("text-title-card text-ink", className)} {...props} />
  );
}

// Describes the sheet. Inside SheetContent.
function SheetDescription({ className, ...props }: React.ComponentProps<"p">) {
  const Description = panels.useModule()?.SheetDescription;
  if (!Description) return null;
  return (
    <Description className={cn("text-body text-ink-2", className)} {...props} />
  );
}

interface SheetCloseProps extends Omit<
  React.ComponentProps<"button">,
  "value"
> {
  asChild?: boolean;
}

// A button that closes the sheet.
function SheetClose({ asChild, children, onClick, ...props }: SheetCloseProps) {
  const sheet = useSheet("SheetClose");
  const Close = panels.useModule()?.SheetClose;
  if (Close) {
    return asChild && React.isValidElement(children) ? (
      <Close render={children} onClick={onClick} {...props} />
    ) : (
      <Close onClick={onClick} {...props}>
        {children}
      </Close>
    );
  }
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      type={asChild ? undefined : "button"}
      {...props}
      onClick={(event: React.MouseEvent<HTMLButtonElement>) => {
        onClick?.(event);
        if (!event.defaultPrevented) sheet.setOpen(false);
      }}
    >
      {children}
    </Comp>
  );
}

export {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
};
