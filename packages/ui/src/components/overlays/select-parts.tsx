"use client";

import {
  createSelectController,
  SelectContent,
  SelectGroup,
  SelectGroupLabel,
  SelectItem,
  SelectItemIndicator,
  Select as SelectRoot,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@ui-sdk/react/select";
import { Check } from "lucide-react";
import * as React from "react";
import { cn } from "../../utils";
import type { TriggerIntent } from "../../utils/pending-trigger";
import { useOpenOnArrival } from "./arrival";
import { keepPersistentElementsUsable } from "./persistent";

// The select's behavior (UI-SDK's select), loaded once a select's trigger is
// about to be used, or once the browser is idle (../select.tsx). Not imported
// by any page.

keepPersistentElementsUsable();

interface SelectProps extends TriggerIntent {
  // "" selects nothing, as with Radix before.
  value: string;
  onValueChange: (value: string) => void;
  // Each item's text, so the trigger shows the selected item's label before
  // the list has ever opened.
  labels: ReadonlyMap<string, string>;
  disabled?: boolean;
  name?: string;
  required?: boolean;
  children?: React.ReactNode;
}

function Select({
  value,
  onValueChange,
  labels,
  disabled,
  name,
  required,
  intent,
  hadFocus,
  trigger,
  children,
}: SelectProps) {
  const [controller] = React.useState(() => createSelectController());
  useOpenOnArrival({ intent, hadFocus, trigger }, () => {
    void controller.open();
  });
  return (
    <SelectRoot<string>
      value={value === "" ? null : value}
      onValueChange={(next) => {
        if (next !== null) onValueChange(next);
      }}
      itemToLabel={(item) => labels.get(item) ?? item}
      disabled={disabled}
      name={name}
      required={required}
      controller={controller}
    >
      {children}
    </SelectRoot>
  );
}

function Trigger(props: React.ComponentProps<"button">) {
  return <SelectTrigger {...props} />;
}

interface ValueProps extends React.ComponentProps<"span"> {
  placeholder?: string;
}

function Value(props: ValueProps) {
  return <SelectValue {...props} />;
}

interface ContentProps extends React.ComponentProps<"div"> {
  side?: "top" | "right" | "bottom" | "left";
  align?: "start" | "center" | "end";
  sideOffset?: number;
  alignOffset?: number;
}

function Content({ className, ...props }: ContentProps) {
  return (
    <SelectContent
      className={cn(
        "z-50 m-0 max-h-[min(24rem,var(--available-height))] min-w-[max(8rem,var(--anchor-width))] overflow-y-auto rounded-md border-0 bg-popover p-1 text-popover-foreground shadow-overlay origin-[var(--transform-origin)] transition-[opacity,transform] duration-150 ease-out data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 motion-reduce:transition-none",
        className,
      )}
      {...props}
    />
  );
}

interface ItemProps extends React.ComponentProps<"div"> {
  value: string;
  disabled?: boolean;
}

function Item({ className, children, ...props }: ItemProps) {
  return (
    <SelectItem<string>
      className={cn(
        "relative flex min-h-8 w-full cursor-default select-none items-center rounded-sm py-1.5 pl-2 pr-8 text-body text-ink outline-none data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
        className,
      )}
      {...props}
    >
      <span className="absolute right-2 flex h-3.5 w-3.5 items-center justify-center">
        <SelectItemIndicator>
          <Check className="h-4 w-4" />
        </SelectItemIndicator>
      </span>
      {children}
    </SelectItem>
  );
}

function Group(props: React.ComponentProps<"div">) {
  return <SelectGroup {...props} />;
}

function Label({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <SelectGroupLabel
      className={cn("px-2 pb-1 pt-2 text-caption text-ink-3", className)}
      {...props}
    />
  );
}

function Separator({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <SelectSeparator
      className={cn("-mx-1 my-1 h-px bg-border", className)}
      {...props}
    />
  );
}

export {
  Content,
  type ContentProps,
  Group,
  Item,
  type ItemProps,
  Label,
  Select,
  Separator,
  Trigger,
  Value,
  type ValueProps,
};
