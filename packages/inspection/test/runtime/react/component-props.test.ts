import { expect, it, vi } from "vitest";
import { serializeComponentProps } from "../../../src/runtime/react/component/component-props.js";

it("serializes cyclic props and React children once while suppressing ownership, refs, secrets and callbacks", () => {
  const callback = vi.fn();
  const children = {
    $$typeof: Symbol.for("react.transitional.element"),
    type: callback,
    props: { children: "Child" },
    _owner: { privateFiber: true },
  };
  const cycle: Record<string, unknown> = { name: "Visible" };
  cycle.self = cycle;
  const value = serializeComponentProps({
    title: "Selected",
    callback,
    children,
    cycle,
    secret: "hidden",
    ref: { current: "private" },
  });
  expect(value).toMatchObject({
    title: "Selected",
    callback: { $type: "function" },
    children: { _owner: { $type: "redacted" } },
    cycle: { self: { $type: "circular" } },
    secret: { $type: "redacted" },
    ref: { $type: "redacted" },
  });
  expect(callback).not.toHaveBeenCalled();
  expect(JSON.stringify(value)).not.toContain("privateFiber");
});

it("keeps ordinary siblings after unreadable values and bounds exceptionally large props", () => {
  const value = serializeComponentProps({
    title: "Selected",
    get broken() {
      throw new Error("private detail");
    },
  });
  expect(value).toMatchObject({ title: "Selected", broken: { $type: "unreadable" } });
  const huge = serializeComponentProps(
    Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`key${i}`, "x".repeat(2000)])),
  );
  expect(huge).toMatchObject({ $type: "truncated" });
  expect(JSON.stringify(huge).length).toBeLessThan(32_769);
});
