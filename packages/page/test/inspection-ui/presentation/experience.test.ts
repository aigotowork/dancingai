// @vitest-environment jsdom
/** @aiPurpose Verify original identity and observation failure semantics without implying live admission or persistence. */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { InspectionTarget } from "../../../src/inspection-ui/presentation/experience/contracts.js";
import { ObservationViewer, TargetSummary } from "../../../src/inspection-ui/presentation/experience/index.js";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const target: InspectionTarget = {
  key: "original",
  kind: "component",
  label: "原提交按钮",
  identity: [{ label: "Document", value: "original-document" }],
};

it("keeps original identity copyable but disables current navigation after withdrawal", async () => {
  const element = document.createElement("div");
  document.body.append(element);
  const root = createRoot(element),
    locate = vi.fn(),
    copy = vi.fn(async () => {});
  try {
    await act(async () =>
      root.render(
        createElement(TargetSummary, {
          target,
          availability: { status: "current", message: "已核实 DOM 页面；没有 Runtime" },
          availabilityLabel: "已核实原页面",
          locate: { label: "定位", run: locate },
          copyIdentity: copy,
        }),
      ),
    );
    expect(element.textContent).toContain("已核实原页面");
    expect(element.textContent).not.toContain("当前可检查");
    expect(locate).not.toHaveBeenCalled();
    expect(copy).not.toHaveBeenCalled();
    await act(async () => element.querySelector<HTMLButtonElement>("button")!.click());
    expect(locate).toHaveBeenCalledTimes(1);
    await act(async () =>
      root.render(
        createElement(TargetSummary, {
          target,
          availability: { status: "unavailable", message: "当前 Document 已更换" },
          locate: { label: "定位", run: locate },
          copyIdentity: copy,
        }),
      ),
    );
    await act(async () => element.querySelector<HTMLButtonElement>("button")!.click());
    expect(locate).toHaveBeenCalledTimes(1);
    expect(element.textContent).toContain("original-document");
    await act(async () => element.querySelectorAll<HTMLButtonElement>("button")[1]!.click());
    expect(copy).toHaveBeenCalledWith("Document: original-document");
    expect(element.textContent).toContain("已复制");
  } finally {
    await act(async () => root.unmount());
    element.remove();
  }
});

it("a failed original bitmap stays a gap; a replacement source is read independently", async () => {
  const element = document.createElement("div");
  document.body.append(element);
  const root = createRoot(element),
    open = vi.fn();
  const observation = {
    key: "observation-one",
    target,
    title: "原现场",
    capturedAt: "2026-10-10T12:00:00Z",
    retention: "saved" as const,
    provenance: "原文件",
    gaps: ["没有具名状态"],
    content: {
      status: "ready" as const,
      kind: "image" as const,
      url: "blob:original",
      alt: "当时截图",
    },
  };
  try {
    await act(async () =>
      root.render(
        createElement(ObservationViewer, {
          observation,
          openOriginal: { label: "打开原文件", run: open },
        }),
      ),
    );
    expect(open).not.toHaveBeenCalled();
    await act(async () => element.querySelector("img")!.dispatchEvent(new Event("error")));
    expect(element.textContent).toContain("原图片无法读取");
    expect(element.textContent).toContain("没有具名状态");
    expect(element.querySelector("img")).toBeNull();
    await act(async () =>
      root.render(
        createElement(ObservationViewer, {
          observation: {
            ...observation,
            key: "another",
            content: { ...observation.content, url: "blob:another" },
          },
        }),
      ),
    );
    expect(element.querySelector("img")?.getAttribute("src")).toBe("blob:another");
    expect(open).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    element.remove();
  }
});
