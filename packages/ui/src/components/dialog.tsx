"use client";

import * as React from "react";
import { cn } from "../utils";
import { loadOnIntent } from "../utils/load-on-intent";
import { Slot } from "../utils/slot";

// A window over the page. Its behavior is UI-SDK's dialog, which a page loads
// only when a dialog opens, or once the browser is idle (overlays/
// dialog-panel.tsx): the parts here hold the open state and the layout, and
// stay out of the page's first download.
const panels = loadOnIntent(() => import("./overlays/dialog-panel"));

interface DialogState {
  open: boolean;
  setOpen: (open: boolean) => void;
  modal: boolean;
}

const DialogContext = React.createContext<DialogState | null>(null);

function useDialog(part: string): DialogState {
  const dialog = React.useContext(DialogContext);
  if (!dialog) throw new Error(`${part} must be inside a Dialog`);
  return dialog;
}

interface DialogProps {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  // Whether the rest of the page is inert while it's open.
  modal?: boolean;
  children?: React.ReactNode;
}

function Dialog({
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  modal = true,
  children,
}: DialogProps) {
  const [uncontrolled, setUncontrolled] = React.useState(defaultOpen);
  const open = openProp ?? uncontrolled;
  const setOpen = (next: boolean) => {
    setUncontrolled(next);
    onOpenChange?.(next);
  };
  return (
    <DialogContext value={{ open, setOpen, modal }}>{children}</DialogContext>
  );
}

interface DialogTriggerProps extends React.ComponentProps<"button"> {
  asChild?: boolean;
}

// A button that opens the dialog. The focus comes back to it on close.
function DialogTrigger({
  asChild,
  onClick,
  onFocus,
  onPointerEnter,
  ...props
}: DialogTriggerProps) {
  const dialog = useDialog("DialogTrigger");
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      type={asChild ? undefined : "button"}
      aria-haspopup="dialog"
      aria-expanded={dialog.open}
      data-state={dialog.open ? "open" : "closed"}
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
        if (!event.defaultPrevented) dialog.setOpen(!dialog.open);
      }}
    />
  );
}

interface DialogContentProps extends React.ComponentProps<"div"> {
  // The close button's name for screen readers, from the app's locale.
  closeLabel?: string;
  // For content without the usual padding, whose title isn't where it expects.
  closeClassName?: string;
  // Runs as the dialog closes; cancel the event after moving the focus
  // yourself, and the focus stays there.
  onCloseAutoFocus?: (event: Event) => void;
}

function DialogContent(props: DialogContentProps) {
  const dialog = useDialog("DialogContent");
  const Panel = panels.useModule(dialog.open)?.DialogPanel;
  // Mounted from the first open on, so it can animate out and return the
  // focus when it closes.
  const [opened, setOpened] = React.useState(dialog.open);
  if (dialog.open && !opened) setOpened(true);
  if (!Panel || !opened) return null;
  return (
    <Panel
      {...props}
      open={dialog.open}
      onOpenChange={dialog.setOpen}
      modal={dialog.modal}
    />
  );
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn("flex flex-col gap-1 pr-6 text-left", className)}
      {...props}
    />
  );
}

function DialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex flex-col-reverse gap-2 sm:flex-row sm:justify-end",
        className,
      )}
      {...props}
    />
  );
}

// Names the dialog. Inside DialogContent.
function DialogTitle({ className, ...props }: React.ComponentProps<"h2">) {
  const Title = panels.useModule()?.DialogTitle;
  if (!Title) return null;
  return (
    <Title className={cn("text-title-card text-ink", className)} {...props} />
  );
}

// Describes the dialog. Inside DialogContent.
function DialogDescription({ className, ...props }: React.ComponentProps<"p">) {
  const Description = panels.useModule()?.DialogDescription;
  if (!Description) return null;
  return (
    <Description className={cn("text-body text-ink-2", className)} {...props} />
  );
}

interface DialogCloseProps extends Omit<
  React.ComponentProps<"button">,
  "value"
> {
  asChild?: boolean;
}

// A button that closes the dialog.
function DialogClose({
  asChild,
  children,
  onClick,
  ...props
}: DialogCloseProps) {
  const dialog = useDialog("DialogClose");
  const Close = panels.useModule()?.DialogClose;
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
        if (!event.defaultPrevented) dialog.setOpen(false);
      }}
    >
      {children}
    </Comp>
  );
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
};
