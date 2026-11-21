// @vitest-environment jsdom
/** @aiPurpose Prevent lightweight status observation from repeatedly invalidating page geometry. */
import { expect, it } from "vitest";
import { LocalProjectConnectionError, localProjectDiagnostic } from "@dancingai/inspection/client";
import { localProjectSource } from "../src/local-project/generated-source.js";

it("does not mutate unchanged rendered status when component generations advance", async () => {
  const source = localProjectSource(true, { projectId: "project", appName: "App" });
  const status = new Function(
    "document",
    `${source}; return { publish: __dancingaiLocalProject.onStatus, dispose: __dancingaiDisposeProjectStatus };`,
  )(document) as {
    publish(value: unknown): void;
    dispose(): void;
  };
  const records: MutationRecord[] = [];
  const observer = new MutationObserver((changes) => records.push(...changes));
  observer.observe(document.body, {
    subtree: true,
    attributes: true,
    childList: true,
    characterData: true,
  });
  const connected = {
    state: "connected",
    project: { appName: "App" },
    components: { status: "ready", indexGeneration: 1 },
  };
  try {
    status.publish(connected);
    await Promise.resolve();
    const node = document.querySelector("[data-dancingai-project-status]");
    expect(node?.textContent).toBe("App · 已连接");
    records.length = 0;
    for (let generation = 2; generation <= 5; generation++) {
      status.publish({
        ...connected,
        components: { ...connected.components, indexGeneration: generation },
      });
      await Promise.resolve();
    }
    expect(records).toEqual([]);
    status.publish({ state: "offline", message: "Server disconnected" });
    await Promise.resolve();
    expect(node?.textContent).toBe("Inspection · 未连接");
    expect(node?.getAttribute("title")).toBe("Server disconnected");
    expect(records.length).toBeGreaterThan(0);
    records.length = 0;
    status.publish({ state: "offline", message: "Server disconnected" });
    await Promise.resolve();
    expect(records).toEqual([]);
  } finally {
    observer.disconnect();
    status.dispose();
  }
});

it("carries the middleware code into Client and renders recovery without hover or HTML injection", async () => {
  const source = localProjectSource(true, { projectId: "p", appName: "App" });
  const host = new Function(
    "document",
    "fetch",
    "LocalProjectConnectionError",
    `${source}; return {connect: __dancingaiLocalProject.connect, publish: __dancingaiLocalProject.onStatus, dispose: __dancingaiDisposeProjectStatus};`,
  )(
    document,
    async () => ({
      ok: false,
      json: async () => ({ error: { code: "removed", message: "<img src=x onerror=alert(1)>" } }),
    }),
    LocalProjectConnectionError,
  );
  try {
    const failure = await host
      .connect(new AbortController().signal)
      .catch((error: unknown) => error);
    expect(failure).toMatchObject({ code: "removed" });
    const diagnostic = localProjectDiagnostic(failure);
    host.publish({ state: "offline", diagnostic });
    const node = document.querySelector("[data-dancingai-project-status]");
    expect(node?.getAttribute("data-code")).toBe("removed");
    expect(node?.textContent).toContain("项目已移除");
    expect(node?.textContent).toContain("显式恢复");
    expect(node?.querySelector("img")).toBeNull();
    const text = node?.textContent;
    host.publish({ state: "connecting", diagnostic });
    expect(node?.textContent).toBe(text);
  } finally {
    host.dispose();
  }
  expect(document.querySelector("[data-dancingai-project-status]")).toBeNull();
});
