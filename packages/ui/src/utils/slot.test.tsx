import { describe, expect, mock, test } from "bun:test";
import type * as React from "react";
import { composeRefs, Slot } from "./slot";

type Props = Record<string, unknown>;

function merged(slot: Props, child: React.ReactElement<Props>): Props {
  const element = Slot({
    ...slot,
    children: child,
  }) as React.ReactElement<Props>;
  return element.props;
}

describe("Slot", () => {
  test("renders the child with the slot's props, the child's winning", () => {
    const props = merged(
      { id: "slot", title: "slot", "aria-label": "Închide" },
      <a href="/devize" title="child">
        Devize
      </a>,
    );
    expect(props).toMatchObject({
      id: "slot",
      title: "child",
      href: "/devize",
      "aria-label": "Închide",
    });
  });

  test("joins class names and merges styles", () => {
    const props = merged(
      { className: "btn", style: { color: "red", margin: 0 } },
      <a href="/" className="link" style={{ color: "blue" }}>
        Acasă
      </a>,
    );
    expect(props.className).toBe("btn link");
    expect(props.style).toEqual({ color: "blue", margin: 0 });
  });

  test("runs both handlers, the child's first, even after preventDefault", () => {
    const calls: string[] = [];
    const props = merged(
      { onClick: mock(() => calls.push("slot")) },
      <a
        href="/"
        onClick={(event) => {
          calls.push("child");
          event.preventDefault();
        }}
      >
        Acasă
      </a>,
    );
    const event = { defaultPrevented: false, preventDefault() {} };
    (props.onClick as (event: unknown) => void)(event);
    expect(calls).toEqual(["child", "slot"]);
  });

  test("keeps the slot's handler when the child has none", () => {
    const onClick = mock(() => {});
    const props = merged({ onClick }, <button type="button" />);
    expect(props.onClick).toBe(onClick);
  });

  test("renders nothing without an element child", () => {
    expect(Slot({ children: "text" })).toBeNull();
  });
});

describe("composeRefs", () => {
  test("sets every ref and clears them on cleanup", () => {
    const object: { current: string | null } = { current: null };
    const seen: (string | null)[] = [];
    const ref = composeRefs<string>(object, (value) => {
      seen.push(value);
    });
    const cleanup = ref("node");
    expect(object.current).toBe("node");
    expect(seen).toEqual(["node"]);
    if (typeof cleanup === "function") cleanup();
    expect(object.current).toBeNull();
    expect(seen).toEqual(["node", null]);
  });
});
