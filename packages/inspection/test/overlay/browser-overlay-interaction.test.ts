import { describe, expect, it, vi } from "vitest";
import { BrowserOverlayInteraction } from "../../src/overlay/browser/browser-overlay-interaction.js";
import type { OverlayInteractionDelegate, OverlayMode } from "../../src/overlay/contracts.js";

const IDLE = { kind: "idle", pointerPolicy: "pass-through" } as const satisfies OverlayMode;
const INSPECT = { kind: "inspect", pointerPolicy: "block" } as const satisfies OverlayMode;
const REVIEW = { kind: "review", pointerPolicy: "block" } as const satisfies OverlayMode;
const REGION = {
  kind: "region-select",
  pointerPolicy: "block",
  returnMode: "review",
} as const satisfies OverlayMode;

describe("BrowserOverlayInteraction", () => {
  it("cancels the active mode when the original tool retains keyboard focus, while excluding its other input", () => {
    const target = {} as EventTarget;
    for (const mode of [INSPECT, REVIEW, REGION]) {
      const fixture = createFixture(undefined, undefined, candidate => candidate === target);
      fixture.interaction.setMode(mode, fixture.delegate);
      fixture.document.dispatch("click", Object.assign(pointerEvent(1, 2).event, {target}));
      fixture.document.dispatch("keydown", Object.assign(keyEvent("C").event, {target}));
      expect(fixture.query.componentAtPoint).not.toHaveBeenCalled();
      expect(fixture.delegate.cancel).not.toHaveBeenCalled();
      const escape = keyEvent("Escape");
      fixture.document.dispatch("keydown", Object.assign(escape.event, {target}));
      expect(fixture.delegate.cancel).toHaveBeenCalledExactlyOnceWith("escape");
      expect(escape.preventDefault).toHaveBeenCalledOnce();
      fixture.interaction.setMode(IDLE, fixture.delegate);
      fixture.document.dispatch("keydown", Object.assign(keyEvent("Escape").event, {target}));
      expect(fixture.delegate.cancel).toHaveBeenCalledOnce();
      fixture.interaction.dispose();
    }
  });
  it("clears a hover immediately on entering tool UI and rejects its pending lookup", async () => {
    const pending = deferred<string>();
    const target = {} as EventTarget;
    const query = vi.fn(() => pending.promise);
    const fixture = createFixture(query, undefined, candidate => candidate === target);
    fixture.interaction.setMode(INSPECT, fixture.delegate);
    fixture.document.dispatch("pointermove", pointerEvent(1, 2).event);
    fixture.document.dispatch("pointermove", Object.assign(pointerEvent(3, 4).event, { target }));
    expect(fixture.delegate.hoverComponent).toHaveBeenLastCalledWith(undefined);
    pending.resolve("obsolete"); await flushPromises();
    expect(fixture.delegate.hoverComponent).not.toHaveBeenCalledWith("obsolete");
    expect(query).toHaveBeenCalledTimes(1);
    fixture.interaction.dispose();
  });
  it("blocks Inspect activation and restores idle business events", async () => {
    const fixture = createFixture();
    fixture.interaction.setMode(INSPECT, fixture.delegate);

    const move = pointerEvent(12, 24);
    const click = pointerEvent(13, 25);
    fixture.document.dispatch("pointermove", move.event);
    fixture.document.dispatch("pointerdown", Object.assign(pointerEvent(13, 25).event, {button: 0, pointerId: 1, isPrimary: true}));
    fixture.document.dispatch("pointerup", Object.assign(click.event, {pointerId: 1}));
    await flushPromises();

    expect(fixture.query.componentAtPoint).toHaveBeenCalledWith({ x: 12, y: 24 });
    expect(fixture.query.componentAtPoint).toHaveBeenCalledWith({ x: 13, y: 25 });
    expect(fixture.delegate.hoverComponent).toHaveBeenCalledWith("component-target");
    expect(fixture.delegate.selectComponent).toHaveBeenCalledWith(
      "component-target",
      { viewport: { x: 13, y: 25 }, page: { x: 113, y: 225 } },
      undefined,
    );
    expect(click.preventDefault).toHaveBeenCalledOnce();
    expect(click.stopPropagation).toHaveBeenCalledOnce();
    for (const type of ["pointerdown", "pointerup", "pointercancel", "mousedown", "mouseup", "touchstart", "touchend", "touchcancel", "auxclick", "dblclick", "dragstart"]) {
      const event = pointerEvent(13, 25);
      fixture.document.dispatch(type, event.event);
      expect(event.preventDefault).toHaveBeenCalledOnce();
    }
    fixture.interaction.setMode(IDLE, fixture.delegate);
    const restored = pointerEvent(13, 25);
    fixture.document.dispatch("pointerdown", Object.assign(pointerEvent(13, 25).event, {button: 0, pointerId: 2, isPrimary: true}));
    fixture.document.dispatch("pointerup", Object.assign(restored.event, {pointerId: 2}));
    expect(restored.preventDefault).not.toHaveBeenCalled();
  });

  it("selects on the completed touch pointer and blocks its compatibility click", async () => {
    const fixture = createFixture();
    fixture.interaction.setMode(INSPECT, fixture.delegate);
    const down = pointerEvent(18, 28), up = pointerEvent(18, 28);
    Object.assign(down.event, {pointerType: 'touch', pointerId: 7, isPrimary: true, button: 0});
    Object.assign(up.event, {pointerType: 'touch', pointerId: 7, isPrimary: true, button: 0});
    fixture.document.dispatch('pointerdown', down.event);
    fixture.document.dispatch('pointerup', up.event);
    const click = Object.assign(up.event, {detail: 1});
    fixture.document.dispatch('click', click);
    await flushPromises();
    expect(fixture.query.componentAtPoint).toHaveBeenCalledExactlyOnceWith({x: 18, y: 28});
    expect(fixture.delegate.selectComponent).toHaveBeenCalledExactlyOnceWith(
      'component-target',
      {viewport: {x: 18, y: 28}, page: {x: 118, y: 228}},
      undefined,
    );
    expect(down.preventDefault).toHaveBeenCalledOnce();
    expect(up.preventDefault).toHaveBeenCalledTimes(2);
    expect((click as unknown as {preventDefault: ReturnType<typeof vi.fn>}).preventDefault).toHaveBeenCalledTimes(2);
    fixture.interaction.setMode(IDLE, fixture.delegate);
    const restored = pointerEvent(18, 28);
    fixture.document.dispatch('click', restored.event);
    await flushPromises();
    expect(fixture.query.componentAtPoint).toHaveBeenCalledTimes(1);
  });

  it("blocks activation only while Review is active and removes replaced listeners", async () => {
    const fixture = createFixture();
    fixture.interaction.setMode(REVIEW, fixture.delegate);

    const pointerDown = pointerEvent(8, 9);
    const click = pointerEvent(8, 9);
    fixture.document.dispatch("pointerdown", Object.assign(pointerDown.event, {button: 0, pointerId: 3, isPrimary: true}));
    fixture.document.dispatch("pointerup", Object.assign(click.event, {pointerId: 3}));
    await flushPromises();

    expect(pointerDown.preventDefault).toHaveBeenCalledOnce();
    expect(click.preventDefault).toHaveBeenCalledOnce();
    expect(fixture.delegate.selectComponent).toHaveBeenCalledWith(
      "component-target",
      { viewport: { x: 8, y: 9 }, page: { x: 108, y: 209 } },
      undefined,
    );

    const contextMenu = pointerEvent(8, 9);
    fixture.document.dispatch("contextmenu", contextMenu.event);
    expect(contextMenu.preventDefault).toHaveBeenCalledOnce();

    fixture.interaction.setMode(IDLE, fixture.delegate);
    const idleClick = pointerEvent(8, 9);
    fixture.document.dispatch("pointerdown", Object.assign(idleClick.event, {button: 0, pointerId: 4, isPrimary: true}));
    fixture.document.dispatch("pointerup", Object.assign(idleClick.event, {pointerId: 4}));
    await flushPromises();
    expect(idleClick.preventDefault).not.toHaveBeenCalled();
    expect(fixture.delegate.selectComponent).toHaveBeenCalledTimes(1);
    expect(fixture.document.listenerCount("click")).toBe(0);
  });

  it("normalizes viewport region evidence and tracks scroll and resize", () => {
    const fixture = createFixture();
    fixture.interaction.setMode(REGION, fixture.delegate);

    const start = pointerEvent(50, 80);
    const move = pointerEvent(20, 100);
    const end = pointerEvent(20, 100);
    fixture.document.dispatch("pointerdown", start.event);
    fixture.document.dispatch("pointermove", move.event);
    fixture.document.dispatch("pointerup", end.event);
    fixture.document.dispatch("scroll", plainEvent());
    fixture.window.dispatch("resize", plainEvent());

    expect(fixture.delegate.selectRegion).toHaveBeenCalledWith(
      { x: 20, y: 80, width: 30, height: 20 },
      {
        selection: { x: 20, y: 80, width: 30, height: 20 },
        pageSelection: { x: 120, y: 280, width: 30, height: 20 },
        center: { viewport: { x: 35, y: 90 }, page: { x: 135, y: 290 } },
      },
    );
    expect(fixture.delegate.previewRegion).toHaveBeenCalledWith({
      x: 20,
      y: 80,
      width: 30,
      height: 20,
    });
    expect(start.preventDefault).toHaveBeenCalledOnce();
    expect(end.preventDefault).toHaveBeenCalledOnce();
    expect(fixture.delegate.viewportChanged).toHaveBeenNthCalledWith(1, "scroll");
    expect(fixture.delegate.viewportChanged).toHaveBeenNthCalledWith(2, "resize");

    const escapeEvent = keyEvent("Escape");
    fixture.document.dispatch("keydown", escapeEvent.event);
    expect(fixture.delegate.cancel).toHaveBeenCalledWith("escape");
    expect(escapeEvent.preventDefault).toHaveBeenCalledOnce();

    fixture.interaction.setMode(IDLE, fixture.delegate);
    const trailingClick = pointerEvent(20, 100);
    fixture.document.dispatch("click", trailingClick.event);
    expect(trailingClick.preventDefault).toHaveBeenCalledOnce();
    const laterClick = pointerEvent(20, 100);
    fixture.document.dispatch("click", laterClick.event);
    expect(laterClick.preventDefault).not.toHaveBeenCalled();
  });

  it("coalesces hover bursts to one active lookup and the newest pending point", async () => {
    const first = deferred<string | undefined>();
    const fixture = createFixture(
      vi
        .fn()
        .mockImplementationOnce(() => first.promise)
        .mockResolvedValue("component-latest"),
    );
    fixture.interaction.setMode(INSPECT, fixture.delegate);

    fixture.document.dispatch("pointermove", pointerEvent(1, 1).event);
    fixture.document.dispatch("pointermove", pointerEvent(2, 2).event);
    fixture.document.dispatch("pointermove", pointerEvent(3, 3).event);
    expect(fixture.query.componentAtPoint).toHaveBeenCalledTimes(1);

    first.resolve("component-old");
    await flushPromises();
    expect(fixture.query.componentAtPoint).toHaveBeenCalledTimes(2);
    expect(fixture.query.componentAtPoint).toHaveBeenLastCalledWith({ x: 3, y: 3 });
    await flushPromises();
    expect(fixture.delegate.hoverComponent).toHaveBeenCalledWith("component-latest");
    expect(fixture.delegate.hoverComponent).not.toHaveBeenCalledWith("component-old");
  });

  it("reports missing and failed component association without exposing browser values", async () => {
    const missing = createFixture(vi.fn(async () => undefined));
    missing.interaction.setMode(REVIEW, missing.delegate);
    missing.document.dispatch("pointerdown", Object.assign(pointerEvent(4, 5).event, {button: 0, pointerId: 5, isPrimary: true}));
    missing.document.dispatch("pointerup", Object.assign(pointerEvent(4, 5).event, {pointerId: 5}));
    await flushPromises();
    expect(missing.delegate.selectComponent).toHaveBeenCalledWith(
      undefined,
      { viewport: { x: 4, y: 5 }, page: { x: 104, y: 205 } },
      "no-component",
    );

    const failed = createFixture(vi.fn(async () => Promise.reject(new Error("unavailable"))));
    failed.interaction.setMode(REVIEW, failed.delegate);
    failed.document.dispatch("pointerdown", Object.assign(pointerEvent(6, 7).event, {button: 0, pointerId: 6, isPrimary: true}));
    failed.document.dispatch("pointerup", Object.assign(pointerEvent(6, 7).event, {pointerId: 6}));
    await flushPromises();
    expect(failed.delegate.selectComponent).toHaveBeenCalledWith(
      undefined,
      { viewport: { x: 6, y: 7 }, page: { x: 106, y: 207 } },
      "query-failed",
    );
  });

  it("retains a stable delayed hover behind an in-flight lookup without shortening a newer delay", async () => {
    vi.useFakeTimers();
    const first = deferred<string | undefined>();
    const second = deferred<string | undefined>();
    const fixture = createFixture(vi.fn().mockImplementationOnce(() => first.promise)
      .mockImplementationOnce(() => second.promise).mockResolvedValue("latest"), 300);
    try {
      fixture.interaction.setMode(INSPECT, fixture.delegate);
      fixture.document.dispatch("pointermove", pointerEvent(1, 1).event);
      await vi.advanceTimersByTimeAsync(299);
      expect(fixture.query.componentAtPoint).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      fixture.document.dispatch("pointermove", pointerEvent(2, 2).event);
      await vi.advanceTimersByTimeAsync(350);
      expect(fixture.query.componentAtPoint).toHaveBeenCalledTimes(1);
      first.resolve("obsolete"); await vi.advanceTimersByTimeAsync(0);
      expect(fixture.query.componentAtPoint).toHaveBeenLastCalledWith({ x: 2, y: 2 });
      fixture.document.dispatch("pointermove", pointerEvent(3, 3).event);
      await vi.advanceTimersByTimeAsync(100);
      second.resolve("also-obsolete"); await vi.advanceTimersByTimeAsync(199);
      expect(fixture.query.componentAtPoint).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(1);
      expect(fixture.query.componentAtPoint).toHaveBeenCalledTimes(3);
      expect(fixture.delegate.hoverComponent).toHaveBeenLastCalledWith("latest");
      expect(fixture.delegate.hoverComponent).not.toHaveBeenCalledWith("obsolete");
      expect(fixture.delegate.hoverComponent).not.toHaveBeenCalledWith("also-obsolete");
    } finally { fixture.interaction.dispose(); vi.useRealTimers(); }
  });

  it("removes all listeners and ignores in-flight hits on deterministic disposal", async () => {
    const hit = deferred<string | undefined>();
    const fixture = createFixture(vi.fn(() => hit.promise));
    fixture.interaction.setMode(INSPECT, fixture.delegate);
    fixture.document.dispatch("pointerdown", Object.assign(pointerEvent(1, 2).event, {button: 0, pointerId: 7, isPrimary: true}));
    fixture.document.dispatch("pointerup", Object.assign(pointerEvent(1, 2).event, {pointerId: 7}));

    fixture.interaction.dispose();
    fixture.interaction.dispose();
    hit.resolve("component-target");
    await flushPromises();

    expect(fixture.delegate.selectComponent).not.toHaveBeenCalled();
    expect(fixture.document.listenerCount()).toBe(0);
    expect(fixture.window.listenerCount()).toBe(0);
    expect(() => fixture.interaction.setMode(INSPECT, fixture.delegate)).toThrowError(
      "Browser overlay interaction is disposed.",
    );
  });
});

class FakeEventTarget {
  private readonly listeners = new Map<string, Set<EventListener>>();

  addEventListener(type: string, listener: EventListener): void {
    const listeners = this.listeners.get(type) ?? new Set<EventListener>();
    listeners.add(listener);
    this.listeners.set(type, listeners);
  }

  removeEventListener(type: string, listener: EventListener): void {
    this.listeners.get(type)?.delete(listener);
  }

  dispatch(type: string, event: Event): void {
    for (const listener of [...(this.listeners.get(type) ?? [])]) listener(event);
  }

  listenerCount(type?: string): number {
    if (type !== undefined) return this.listeners.get(type)?.size ?? 0;
    return [...this.listeners.values()].reduce((count, listeners) => count + listeners.size, 0);
  }
}

function createFixture(componentAtPoint = vi.fn(async () => "component-target"), hoverDelayMs?: number, isToolUiTarget?: (target: EventTarget | null) => boolean) {
  const document = new FakeEventTarget();
  const window = Object.assign(new FakeEventTarget(), { scrollX: 100, scrollY: 200 });
  const query = {
    componentAtPoint,
    componentHighlight: vi.fn(),
  };
  const delegate = {
    hoverComponent: vi.fn(),
    selectComponent: vi.fn(),
    selectRegion: vi.fn(),
    previewRegion: vi.fn(),
    cancel: vi.fn(),
    viewportChanged: vi.fn(),
  } satisfies OverlayInteractionDelegate;
  const interaction = new BrowserOverlayInteraction({
    query,
    hoverDelayMs,
    ...(isToolUiTarget ? { isToolUiTarget } : {}),
    document: Object.assign(document, { defaultView: window }) as unknown as Document,
    window: window as unknown as Window,
  });
  return { document, window, query, delegate, interaction };
}

function pointerEvent(x: number, y: number) {
  const preventDefault = vi.fn();
  const stopPropagation = vi.fn();
  const stopImmediatePropagation = vi.fn();
  const event = {
    clientX: x,
    clientY: y,
    cancelable: true,
    preventDefault,
    stopPropagation,
    stopImmediatePropagation,
  } as unknown as Event;
  return { event, preventDefault, stopPropagation, stopImmediatePropagation };
}

function keyEvent(key: string) {
  const event = pointerEvent(0, 0);
  return { ...event, event: Object.assign(event.event, { key }) };
}

function plainEvent(): Event {
  return {
    cancelable: false,
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
    stopImmediatePropagation: vi.fn(),
  } as unknown as Event;
}

async function flushPromises(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

function deferred<T>(): { readonly promise: Promise<T>; resolve(value: T): void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((next) => {
    resolve = next;
  });
  return { promise, resolve };
}
