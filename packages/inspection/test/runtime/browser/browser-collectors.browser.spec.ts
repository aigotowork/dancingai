import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test("collects and reverses browser evidence in a real Chromium realm", async ({ page }) => {
  await page.route("https://runtime-browser.test/**", async (route) => {
    const url = new URL(route.request().url());
    await route.fulfill(
      url.pathname === "/"
        ? { body: "<!doctype html><body></body>", contentType: "text/html", status: 200 }
        : { body: "", status: 204 },
    );
  });
  await page.goto("https://runtime-browser.test/");
  const bundle = await readFile(new URL("../../../dist/runtime/browser/index.js", import.meta.url), "utf8");

  const evidence = await page.evaluate(async (source) => {
    const moduleUrl = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
    const runtime = (await import(moduleUrl)) as {
      createBrowserCollectors(options: Record<string, unknown>): {
        install(): void;
        dispose(): void;
      };
    };
    URL.revokeObjectURL(moduleUrl);

    const errors: unknown[] = [];
    const network: unknown[] = [];
    const interactions: unknown[] = [];
    const navigation: unknown[] = [];
    const timeline: unknown[] = [];
    const diagnostics: string[] = [];
    const originals = {
      consoleError: console.error,
      fetch: window.fetch,
      xhrOpen: XMLHttpRequest.prototype.open,
      historyPush: history.pushState,
    };
    const collectors = runtime.createBrowserCollectors({
      errorSink: { emit: (record: unknown) => errors.push(record) },
      networkSink: { emit: (record: unknown) => network.push(record) },
      interactionSink: { emit: (record: unknown) => interactions.push(record) },
      navigationSink: { emit: (record: unknown) => navigation.push(record) },
      timelineSink: { emit: (record: unknown) => timeline.push(record) },
      diagnostics: (error: unknown, context: string) =>
        diagnostics.push(`${context}: ${String(error)}`),
      resolveComponent: () => ({
        status: "ok",
        component: {
          id: "browser-component",
          useSiteId: "browser-use-site",
          displayName: "Button",
          childrenIds: [],
          flags: {},
          lastSeenAt: Date.now(),
        },
      }),
    });
    collectors.install();
    collectors.install();

    const button = document.createElement("button");
    button.id = "submit";
    document.body.append(button);
    button.click();
    window.dispatchEvent(new ErrorEvent("error", { error: new Error("browser failure") }));
    await fetch("/fetch?token=secret");
    await new Promise<void>((resolve) => {
      const xhr = new XMLHttpRequest();
      xhr.addEventListener("loadend", () => resolve());
      xhr.open("GET", "/xhr?password=secret");
      xhr.send();
    });
    history.pushState({}, "", "/next?token=secret");
    await new Promise((resolve) => setTimeout(resolve, 0));

    collectors.dispose();
    collectors.dispose();
    return {
      errors,
      network,
      interactions,
      navigation,
      timeline,
      diagnostics,
      restored:
        console.error === originals.consoleError &&
        window.fetch === originals.fetch &&
        XMLHttpRequest.prototype.open === originals.xhrOpen &&
        history.pushState === originals.historyPush,
    };
  }, bundle);

  expect(evidence.restored).toBe(true);
  expect(evidence.errors).toHaveLength(1);
  expect(evidence.network).toHaveLength(2);
  expect(evidence.interactions).toHaveLength(1);
  expect(evidence.interactions[0]).toMatchObject({ componentId: "browser-component" });
  expect(evidence.navigation).toHaveLength(1);
  expect(evidence.timeline).toHaveLength(5);
  expect(evidence.diagnostics).toEqual([]);
  expect(JSON.stringify(evidence)).not.toContain("secret");
});
