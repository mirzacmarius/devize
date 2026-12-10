"use client";

import {
  createTooltipController,
  TooltipContent,
  Tooltip as TooltipRoot,
  TooltipTrigger,
} from "@ui-sdk/react/tooltip";
import * as React from "react";
import { cn } from "../../utils";
import { keepPersistentElementsUsable } from "./persistent";

// The tooltip's behavior (UI-SDK), loaded once a pointer or the focus
// reaches a trigger, or once the browser is idle (../tooltip.tsx). Not
// imported by any page.

keepPersistentElementsUsable();

interface TooltipProps {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  delay?: number;
  // A pointer or the focus was on the trigger before this module arrived:
  // the tooltip shows at once.
  pending: React.RefObject<boolean>;
  children?: React.ReactNode;
}

function Tooltip({ onOpenChange, pending, children, ...props }: TooltipProps) {
  const [controller] = React.useState(() => createTooltipController());
  React.useLayoutEffect(() => {
    if (!pending.current) return;
    pending.current = false;
    void controller.open();
  }, [controller, pending]);
  return (
    <TooltipRoot
      controller={controller}
      onOpenChange={onOpenChange && ((open) => onOpenChange(open))}
      {...props}
    >
      {children}
    </TooltipRoot>
  );
}

interface TriggerProps extends React.ComponentProps<"button"> {
  asChild?: boolean;
}

function Trigger({ asChild, children, ...props }: TriggerProps) {
  return asChild && React.isValidElement(children) ? (
    <TooltipTrigger render={children as React.ReactElement} {...props} />
  ) : (
    <TooltipTrigger {...props}>{children}</TooltipTrigger>
  );
}

interface ContentProps extends React.ComponentProps<"div"> {
  side?: "top" | "right" | "bottom" | "left";
  align?: "start" | "center" | "end";
  sideOffset?: number;
  alignOffset?: number;
}

function Content({ className, sideOffset = 4, ...props }: ContentProps) {
  return (
    <TooltipContent
      sideOffset={sideOffset}
      className={cn(
        "z-50 m-0 overflow-hidden rounded-md bg-popover px-2.5 py-1.5 text-meta text-popover-foreground shadow-overlay",
        "origin-[var(--transform-origin)] transition-[opacity,transform] duration-150 ease-out data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 data-[instant]:transition-none motion-reduce:transition-none",
        className,
      )}
      {...props}
    />
  );
}

export { Content, type ContentProps, Tooltip, Trigger, type TriggerProps };
