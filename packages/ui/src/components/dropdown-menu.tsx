"use client";

import * as React from "react";
import { cn } from "../utils";
import { loadOnIntent } from "../utils/load-on-intent";
import {
  PendingTrigger,
  type TriggerIntent,
  useTriggerIntent,
} from "../utils/pending-trigger";
import { composeRefs } from "../utils/slot";
import type * as Parts from "./overlays/menu-parts";

// A menu of actions opened from a button. Its behavior is UI-SDK's menu,
// which a page loads once a pointer or the focus reaches a trigger, or once
// the browser is idle (overlays/menu-parts.tsx). Until then the trigger is a
// plain button that remembers a press, and the menu opens as soon as the
// behavior is here.
const menus = loadOnIntent(() => import("./overlays/menu-parts"));

interface MenuState extends TriggerIntent {
  open: boolean;
  setOpen: (open: boolean) => void;
}

const MenuContext = React.createContext<MenuState | null>(null);

function useMenu(part: string): MenuState {
  const menu = React.useContext(MenuContext);
  if (!menu) throw new Error(`${part} must be inside a DropdownMenu`);
  return menu;
}

interface DropdownMenuProps {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  // false lets a press outside the open menu reach what it lands on.
  modal?: boolean;
  children?: React.ReactNode;
}

function DropdownMenu({
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  modal = true,
  children,
}: DropdownMenuProps) {
  const parts = menus.useModule();
  const [uncontrolled, setUncontrolled] = React.useState(defaultOpen);
  const open = openProp ?? uncontrolled;
  const { intent, hadFocus, trigger } = useTriggerIntent();
  const setOpen = (next: boolean) => {
    setUncontrolled(next);
    onOpenChange?.(next);
  };
  const state = { open, setOpen, intent, hadFocus, trigger };
  return (
    <MenuContext value={state}>
      {parts ? (
        <parts.Menu
          open={open}
          onOpenChange={setOpen}
          modal={modal}
          intent={intent}
          hadFocus={hadFocus}
          trigger={trigger}
        >
          {children}
        </parts.Menu>
      ) : (
        children
      )}
    </MenuContext>
  );
}

// The button that opens the menu.
function DropdownMenuTrigger({ ref, ...props }: Parts.TriggerProps) {
  const menu = useMenu("DropdownMenuTrigger");
  const parts = menus.useModule();
  if (!parts) {
    return (
      <PendingTrigger
        ref={ref}
        state={menu}
        warm={menus.warm}
        popup="menu"
        {...props}
      />
    );
  }
  return (
    <parts.Trigger
      data-state={menu.open ? "open" : "closed"}
      {...props}
      ref={composeRefs(ref, menu.trigger)}
    />
  );
}

/**
 * A part that renders the loaded behavior's part. It's only ever inside the
 * menu's content, which shows once the behavior is here.
 */
function loadedPart<Name extends keyof typeof Parts>(name: Name) {
  type Props = React.ComponentProps<(typeof Parts)[Name]>;
  function Part(props: Props) {
    const parts = menus.useModule();
    if (!parts) return null;
    const Loaded = parts[name] as React.ComponentType<object>;
    return <Loaded {...(props as object)} />;
  }
  return Part;
}

const DropdownMenuContent = loadedPart("Content");
const DropdownMenuItem = loadedPart("Item");
const DropdownMenuCheckboxItem = loadedPart("CheckboxItem");
const DropdownMenuRadioGroup = loadedPart("RadioGroup");
const DropdownMenuRadioItem = loadedPart("RadioItem");
const DropdownMenuGroup = loadedPart("Group");
const DropdownMenuSeparator = loadedPart("Separator");
const DropdownMenuSub = loadedPart("Sub");
const DropdownMenuSubTrigger = loadedPart("SubTrigger");
const DropdownMenuSubContent = loadedPart("SubContent");

function DropdownMenuLabel({
  className,
  inset,
  ...props
}: React.ComponentProps<"div"> & { inset?: boolean }) {
  return (
    <div
      className={cn(
        "px-2 pb-1 pt-2 text-caption text-ink-3",
        inset && "pl-8",
        className,
      )}
      {...props}
    />
  );
}

function DropdownMenuShortcut({
  className,
  ...props
}: React.ComponentProps<"span">) {
  return (
    <span
      className={cn("ml-auto text-meta text-ink-3", className)}
      {...props}
    />
  );
}

export {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
};
