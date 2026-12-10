"use client";

import {
  createMenuController,
  MenuCheckboxItem,
  MenuContent,
  MenuGroup,
  MenuItem,
  MenuItemIndicator,
  MenuRadioGroup,
  MenuRadioItem,
  Menu as MenuRoot,
  MenuSeparator,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
  MenuTrigger,
} from "@ui-sdk/react/menu";
import { Check, ChevronRight, Circle } from "lucide-react";
import * as React from "react";
import { cn } from "../../utils";
import type { TriggerIntent } from "../../utils/pending-trigger";
import { useOpenOnArrival } from "./arrival";
import { keepPersistentElementsUsable } from "./persistent";

// The dropdown menu's behavior (UI-SDK's menu), loaded once a menu's trigger
// is about to be used, or once the browser is idle (../dropdown-menu.tsx).
// Not imported by any page.

keepPersistentElementsUsable();

interface MenuProps extends TriggerIntent {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  modal: boolean;
  children?: React.ReactNode;
}

function Menu({
  open,
  onOpenChange,
  modal,
  intent,
  hadFocus,
  trigger,
  children,
}: MenuProps) {
  const [controller] = React.useState(() => createMenuController());
  useOpenOnArrival({ intent, hadFocus, trigger }, (kind) => {
    void controller.open({ focus: kind === "keyboard" ? "first" : "popup" });
  });
  return (
    <MenuRoot
      open={open}
      onOpenChange={(next) => onOpenChange(next)}
      // An outside press closes the menu and goes no further.
      modal={modal ? "pointer" : false}
      controller={controller}
    >
      {children}
    </MenuRoot>
  );
}

interface TriggerProps extends React.ComponentProps<"button"> {
  asChild?: boolean;
}

function Trigger({ asChild, children, ...props }: TriggerProps) {
  return asChild && React.isValidElement(children) ? (
    <MenuTrigger render={children as React.ReactElement} {...props} />
  ) : (
    <MenuTrigger {...props}>{children}</MenuTrigger>
  );
}

const popupClass =
  "z-50 m-0 min-w-[8rem] overflow-hidden rounded-md border-0 bg-popover p-1 text-popover-foreground shadow-overlay origin-[var(--transform-origin)] transition-[opacity,transform] duration-150 ease-out data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 motion-reduce:transition-none";

interface ContentProps extends React.ComponentProps<"div"> {
  side?: "top" | "right" | "bottom" | "left";
  align?: "start" | "center" | "end";
  sideOffset?: number;
  alignOffset?: number;
}

function Content({ className, ...props }: ContentProps) {
  return <MenuContent className={cn(popupClass, className)} {...props} />;
}

const itemClass =
  "relative flex min-h-8 cursor-default select-none items-center gap-2 rounded-sm px-2 py-1.5 text-body text-ink-2 outline-none transition-colors data-[highlighted]:bg-tile data-[highlighted]:text-ink data-[disabled]:pointer-events-none data-[disabled]:opacity-45 [&_svg]:size-4 [&_svg]:shrink-0";

interface ItemProps extends Omit<React.ComponentProps<"div">, "onSelect"> {
  asChild?: boolean;
  inset?: boolean;
  disabled?: boolean;
  // Runs when the item is chosen; prevent the event's default to keep the
  // menu open. What it returns is ignored, so the menu closes at once even
  // for an async handler.
  onSelect?: (event: Event) => void;
}

function Item({
  asChild,
  inset,
  className,
  children,
  onSelect,
  ...props
}: ItemProps) {
  const shared = {
    className: cn(itemClass, inset && "pl-8", className),
    onSelect: onSelect && ((event: Event) => void onSelect(event)),
    ...props,
  };
  return asChild && React.isValidElement(children) ? (
    <MenuItem render={children as React.ReactElement} {...shared} />
  ) : (
    <MenuItem {...shared}>{children}</MenuItem>
  );
}

const choiceClass =
  "relative flex min-h-8 cursor-default select-none items-center gap-2 rounded-sm py-1.5 pl-8 pr-2 text-body text-ink-2 outline-none transition-colors data-[highlighted]:bg-tile data-[highlighted]:text-ink data-[checked]:text-ink data-[disabled]:pointer-events-none data-[disabled]:opacity-45";

interface CheckboxItemProps extends Omit<
  React.ComponentProps<"div">,
  "onSelect" | "defaultChecked"
> {
  value?: string;
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  disabled?: boolean;
}

function CheckboxItem({
  className,
  children,
  value,
  onCheckedChange,
  ...props
}: CheckboxItemProps) {
  const id = React.useId();
  return (
    <MenuCheckboxItem
      className={cn(choiceClass, className)}
      value={value ?? id}
      // Like every other item, choosing it closes the menu.
      closeOnSelect
      onCheckedChange={
        onCheckedChange && ((checked) => onCheckedChange(checked))
      }
      {...props}
    >
      <span className="absolute left-2 flex h-3.5 w-3.5 items-center justify-center">
        <MenuItemIndicator>
          <Check className="h-4 w-4" aria-hidden />
        </MenuItemIndicator>
      </span>
      {children}
    </MenuCheckboxItem>
  );
}

interface RadioGroupProps extends Omit<
  React.ComponentProps<"div">,
  "defaultValue" | "onChange"
> {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
}

function RadioGroup({ onValueChange, ...props }: RadioGroupProps) {
  return (
    <MenuRadioGroup
      onValueChange={onValueChange && ((value) => onValueChange(value))}
      {...props}
    />
  );
}

interface RadioItemProps extends Omit<React.ComponentProps<"div">, "onSelect"> {
  value: string;
  disabled?: boolean;
}

function RadioItem({ className, children, ...props }: RadioItemProps) {
  return (
    <MenuRadioItem
      className={cn(choiceClass, className)}
      // Like every other item, choosing it closes the menu.
      closeOnSelect
      {...props}
    >
      <span className="absolute left-2 flex h-3.5 w-3.5 items-center justify-center">
        <MenuItemIndicator>
          <Circle className="h-2 w-2 fill-current" aria-hidden />
        </MenuItemIndicator>
      </span>
      {children}
    </MenuRadioItem>
  );
}

interface SubTriggerProps extends React.ComponentProps<"div"> {
  inset?: boolean;
  disabled?: boolean;
}

function SubTrigger({ className, inset, children, ...props }: SubTriggerProps) {
  return (
    <MenuSubTrigger
      className={cn(
        "flex min-h-8 cursor-default select-none items-center gap-2 rounded-sm px-2 py-1.5 text-body text-ink-2 outline-none data-[highlighted]:bg-tile data-[open]:bg-tile data-[highlighted]:text-ink data-[open]:text-ink [&_svg]:size-4 [&_svg]:shrink-0",
        inset && "pl-8",
        className,
      )}
      {...props}
    >
      {children}
      <ChevronRight className="ml-auto h-4 w-4" aria-hidden />
    </MenuSubTrigger>
  );
}

function SubContent({ className, ...props }: ContentProps) {
  return <MenuSubContent className={cn(popupClass, className)} {...props} />;
}

function Separator({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <MenuSeparator
      className={cn("-mx-1 my-1 h-px bg-border", className)}
      {...props}
    />
  );
}

export {
  CheckboxItem,
  Content,
  Item,
  Menu,
  MenuGroup as Group,
  MenuSub as Sub,
  RadioGroup,
  RadioItem,
  Separator,
  SubContent,
  SubTrigger,
  Trigger,
  type TriggerProps,
};
