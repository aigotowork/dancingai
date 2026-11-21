/** @aiPurpose Own automatic and manual comment placement without changing target or editor authority. */
import { useLayoutEffect, useRef, type RefObject } from "react";
import {
  bindFloatingPanelDrag,
  createPanelPreferences,
  type FloatingPanelDrag,
  type FloatingPanelPosition,
} from "@dancingai/ui/dom";
export interface CommentAnchor {
  x: number;
  y: number;
}
export interface CommentPlacementOptions {
  mode: "standard" | "lightweight";
  active: boolean;
  anchor?: CommentAnchor;
}

/** @aiPurpose Keep one floating comment reachable in both presentations. @aiUsage Bind the dedicated move control, not editing or selection controls; manual positions live with this mount. */
export function useCommentPlacement(
  panel: RefObject<HTMLElement | null>,
  handle: RefObject<HTMLElement | null>,
  document: Document,
  options: CommentPlacementOptions,
) {
  const latest = useRef(options),
    owner = useRef<{ refresh(): void } | undefined>(undefined);
  latest.current = options;
  useLayoutEffect(() => {
    const element = panel.current,
      control = handle.current,
      view = document.defaultView;
    if (!element || !control || !view) return;
    const preferences = createPanelPreferences(document, "page");
    const positions: Partial<Record<CommentPlacementOptions["mode"], FloatingPanelPosition>> = {};
    const stored = preferences.read("feedback").position;
    if (stored) positions.standard = stored;
    let lastManual: FloatingPanelPosition | undefined;
    let binding: FloatingPanelDrag | undefined,
      boundMode: CommentPlacementOptions["mode"] | undefined;
    const token = (name: string, fallback: number) => {
      const value = Number.parseFloat(view.getComputedStyle(element).getPropertyValue(name));
      return Number.isFinite(value) ? value : fallback;
    };
    function viewport() {
      const visible = view!.visualViewport;
      return {
        x: visible?.offsetLeft ?? 0,
        y: visible?.offsetTop ?? 0,
        width: visible?.width ?? view!.innerWidth,
        height: visible?.height ?? view!.innerHeight,
      };
    }
    function reachable(point: FloatingPanelPosition): FloatingPanelPosition {
      const area = viewport(),
        box = element!.getBoundingClientRect(),
        grip = control!.getBoundingClientRect();
      return {
        x: Math.max(area.x, Math.min(area.x + area.width - box.width, point.x)),
        y: Math.max(
          area.y,
          Math.min(area.y + area.height - grip.height - (grip.top - box.top), point.y),
        ),
      };
    }
    function remember(
      mode: CommentPlacementOptions["mode"],
      position: FloatingPanelPosition,
      save = false,
    ) {
      positions[mode] = { ...position };
      lastManual = { ...position };
      // Keep the pre-existing standard preference; inline placement adds no storage.
      if (save && mode === "standard") preferences.save("feedback", { position });
    }
    function release() {
      binding?.dispose();
      binding = undefined;
      boundMode = undefined;
    }
    function bind(position: FloatingPanelPosition, mode: CommentPlacementOptions["mode"]) {
      release();
      binding = bindFloatingPanelDrag(element!, control!, {
        position,
        onPositionChange: (value) => remember(mode, value, true),
      });
      boundMode = mode;
    }
    function refresh() {
      const current = latest.current;
      if (!current.active) {
        release();
        return;
      }
      if (boundMode !== undefined && boundMode !== current.mode) release();
      const area = viewport(),
        inset = token("--dv-light-inset", 16),
        shelf = token("--dv-light-toolbar-bottom", 64);
      element!.style.setProperty(
        "--dv-comment-max-height",
        `${Math.max(0, area.height - inset * 2 - (current.mode === "lightweight" ? shelf : 0))}px`,
      );
      element!.style.setProperty(
        "--dv-comment-max-width",
        `${Math.max(0, area.width - inset * 2)}px`,
      );
      let box = element!.getBoundingClientRect();
      if (!box.width || !box.height || !control!.getBoundingClientRect().height) {
        release();
        return;
      }
      if (!binding && !positions[current.mode] && lastManual)
        positions[current.mode] = { ...lastManual };
      let desired = positions[current.mode];
      if (desired && binding) {
        binding.refresh();
        box = element!.getBoundingClientRect();
        desired = { x: box.left, y: box.top };
      }
      if (!desired) {
        if (current.mode === "lightweight") {
          const narrow = area.width <= token("--dv-light-breakpoint", 600),
            anchor = current.anchor;
          desired = {
            x: narrow
              ? area.x + inset
              : anchor
                ? anchor.x - box.width / 2
                : area.x + area.width - box.width - inset,
            y:
              narrow || !anchor
                ? area.y + area.height - box.height - inset - shelf
                : anchor.y + token("--dv-light-gap", 12),
          };
          desired = {
            x: Math.max(
              area.x + inset,
              Math.min(area.x + area.width - box.width - inset, desired.x),
            ),
            y: Math.max(
              area.y + inset,
              Math.min(area.y + area.height - box.height - inset - shelf, desired.y),
            ),
          };
        } else desired = { x: box.left, y: box.top };
      }
      const next = reachable(desired);
      if (!binding || Math.abs(box.left - next.x) >= 0.01 || Math.abs(box.top - next.y) >= 0.01)
        bind(next, current.mode);
      if (positions[current.mode]) remember(current.mode, next);
    }
    function claim(event: PointerEvent) {
      if (
        !latest.current.active ||
        event.button !== 0 ||
        event.isPrimary === false ||
        event.defaultPrevented ||
        event.composedPath().some(node => node instanceof view!.Element && node !== control && node.matches("button,input,textarea,select,a,summary"))
      )
        return;
      const box = element!.getBoundingClientRect();
      if (!box.width || !box.height) return;
      remember(latest.current.mode, { x: box.left, y: box.top });
      control!.focus({ preventScroll: true });
    }
    function key(event: KeyboardEvent) {
      if (
        !latest.current.active ||
        event.target !== control ||
        event.isComposing ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      refresh();
      if (!binding) return;
      const box = element!.getBoundingClientRect(),
        step =
          token("--dv-comment-key-step", 20) *
          (event.shiftKey ? token("--dv-comment-key-boost", 4) : 1);
      const next = reachable({
        x: box.left + (event.key === "ArrowRight" ? step : event.key === "ArrowLeft" ? -step : 0),
        y: box.top + (event.key === "ArrowDown" ? step : event.key === "ArrowUp" ? -step : 0),
      });
      // position is the existing public restore port; rebind only presentation.
      bind(next, latest.current.mode);
      remember(latest.current.mode, next, true);
    }
    control.addEventListener("pointerdown", claim, true);
    control.addEventListener("keydown", key);
    let resizeFrame: number | undefined;
    const scheduleRefresh = () => {if (resizeFrame === undefined) resizeFrame = view.requestAnimationFrame(() => {resizeFrame = undefined; refresh();});};
    const observer =
      typeof view.ResizeObserver === "function" ? new view.ResizeObserver(scheduleRefresh) : undefined;
    observer?.observe(element);
    observer?.observe(control);
    view.addEventListener("resize", refresh);
    view.visualViewport?.addEventListener("resize", refresh);
    view.visualViewport?.addEventListener("scroll", refresh);
    owner.current = { refresh };
    refresh();
    return () => {
      owner.current = undefined;
      release();
      observer?.disconnect();
      if (resizeFrame !== undefined) view.cancelAnimationFrame(resizeFrame);
      control.removeEventListener("pointerdown", claim, true);
      control.removeEventListener("keydown", key);
      view.removeEventListener("resize", refresh);
      view.visualViewport?.removeEventListener("resize", refresh);
      view.visualViewport?.removeEventListener("scroll", refresh);
    };
  }, [panel, handle, document]);
  useLayoutEffect(() => {
    owner.current?.refresh();
  });
}
