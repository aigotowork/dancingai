// @vitest-environment jsdom
import { createBrowserOverlayAgent } from "@dancingai/inspection/overlay";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createClientInteractionControlLifecycle } from "../../../src/client/page/interaction-control-lifecycle.js";
import { createClientPageHostLifecycle } from "../../../src/client/page/page-host-lifecycle.js";
import { createClientRuntimeReviewSessionLifecycle } from "../../../src/client/review/runtime-review-session-lifecycle.js";

const cleanup: Array<() => void> = [];
afterEach(() => {
  for (const dispose of cleanup.splice(0).reverse()) dispose();
  document.body.replaceChildren();
});

describe("page host interaction boundary", () => {
  it("delivers closed-shadow Cancel clicks without selection in Inspect, Review and Region modes", async () => {
    const fixture = createFixture();
    const host = mountHost(fixture.hosts);
    const cancel = vi.fn();
    host.button.addEventListener("click", cancel);
    const seenTargets: EventTarget[] = [];
    const capture = (event: Event) => {
      if (event.target) seenTargets.push(event.target);
    };
    document.addEventListener("click", capture, true);
    cleanup.push(() => document.removeEventListener("click", capture, true));

    for (const enter of [
      () => fixture.overlay.enableInspectMode(),
      () => fixture.overlay.enableReviewMode(),
      () => fixture.overlay.startRegionSelect(),
    ]) {
      enter();
      for (const type of [
        "pointermove",
        "pointerdown",
        "pointerup",
        "click",
        "auxclick",
        "dblclick",
        "contextmenu",
      ]) {
        expect(dispatch(host.button, type).defaultPrevented, type).toBe(false);
      }
    }
    await Promise.resolve();
    expect(host.element.shadowRoot).toBeNull();
    expect(seenTargets).toEqual([host.element, host.element, host.element]);
    expect(cancel).toHaveBeenCalledTimes(3);
    expect(fixture.query.componentAtPoint).not.toHaveBeenCalled();
    expect(fixture.selected).not.toHaveBeenCalled();
  });

  it("keeps business and stale or lookalike hosts subject to Review while recognizing a reopened host", async () => {
    const fixture = createFixture();
    const host = mountHost(fixture.hosts);
    fixture.overlay.enableReviewMode();
    const business = document.createElement("div");
    business.setAttribute("data-dancingai-review-control-host", "");
    const businessButton = document.createElement("button");
    business.attachShadow({ mode: "closed" }).append(businessButton);
    document.body.append(business);
    const activated = vi.fn();
    businessButton.addEventListener("click", activated);
    expect(dispatch(businessButton, "pointerdown").defaultPrevented).toBe(true);
    expect(dispatch(businessButton, "pointerup").defaultPrevented).toBe(true);
    expect(dispatch(businessButton, "click").defaultPrevented).toBe(true);
    await Promise.resolve();
    expect(activated).not.toHaveBeenCalled();
    expect(fixture.query.componentAtPoint).toHaveBeenCalledOnce();

    host.lease?.close();
    document.body.append(host.element);
    expect(dispatch(host.button, "click").defaultPrevented).toBe(true);
    const reopened = mountHost(fixture.hosts);
    expect(dispatch(reopened.button, "click").defaultPrevented).toBe(false);
    reopened.element.remove();
    expect(fixture.hosts.ownsEventTarget(reopened.element)).toBe(false);
  });

  it("abandons a drag ending on tool chrome and leaves Cancel usable beside a trailing business click blocker", () => {
    const fixture = createFixture();
    const host = mountHost(fixture.hosts);
    const business = document.createElement("button");
    document.body.append(business);
    fixture.overlay.enableReviewMode();
    fixture.overlay.startRegionSelect();
    expect(dispatch(business, "pointerdown", 10, 10).defaultPrevented).toBe(true);
    expect(dispatch(host.button, "pointerup", 30, 30).defaultPrevented).toBe(false);
    dispatch(business, "pointerup", 40, 40);
    expect(fixture.query.componentAtPoint).not.toHaveBeenCalled();

    dispatch(business, "pointerdown", 10, 10);
    dispatch(business, "pointerup", 30, 30);
    fixture.overlay.reset();
    expect(dispatch(host.button, "click").defaultPrevented).toBe(false);
    expect(dispatch(business, "click").defaultPrevented).toBe(true);
    expect(dispatch(business, "click").defaultPrevented).toBe(false);
  });
});

function createFixture() {
  const sessions = createClientRuntimeReviewSessionLifecycle();
  const interactions = createClientInteractionControlLifecycle(sessions);
  const hosts = createClientPageHostLifecycle(sessions, interactions, { document });
  const query = {
    componentAtPoint: vi.fn(async () => "business-component"),
    componentHighlight: vi.fn(async () => undefined),
  };
  const selected = vi.fn();
  const overlay = createBrowserOverlayAgent({
    query,
    document,
    window,
    isToolUiTarget: hosts.ownsEventTarget,
    onSelection: selected,
  });
  cleanup.push(() => {
    hosts.dispose();
    overlay.dispose();
    interactions.dispose();
    sessions.dispose();
  });
  return { hosts, overlay, query, selected };
}

function mountHost(hosts: ReturnType<typeof createClientPageHostLifecycle>) {
  const element = document.createElement("div");
  const button = document.createElement("button");
  button.textContent = "Cancel";
  element.attachShadow({ mode: "closed" }).append(button);
  const lease = hosts.openReviewHost({
    search: "?dancingai=true",
    mount() {
      document.body.append(element);
      return { element, dispose: () => element.remove() };
    },
  });
  return { element, button, lease };
}

function dispatch(target: HTMLElement, type: string, clientX = 20, clientY = 20): MouseEvent {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    composed: true,
    clientX,
    clientY,
  });
  if (type.startsWith("pointer")) Object.assign(event, {pointerId: 1, isPrimary: true});
  target.dispatchEvent(event);
  return event;
}
