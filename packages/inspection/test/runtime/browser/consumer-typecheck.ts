import {
  type ComponentAttribution,
  createBrowserCollectors,
  createBrowserRealm,
} from "@dancingai/inspection/browser";
import type { ComponentIndexRecord } from "@dancingai/inspection-contracts/values";

function consumeRuntimeBrowser(component: ComponentIndexRecord): void {
  const realm = createBrowserRealm(window);
  const records: unknown[] = [];
  const resolveComponent = (): ComponentAttribution => ({ status: "ok", component });
  const collectors = createBrowserCollectors({
    realm,
    networkCapture: { request: true, response: true, maxBodyBytes: 32768 },
    errorSink: { emit: (record) => records.push(record) },
    networkSink: { emit: (record) => records.push(record) },
    interactionSink: { emit: (record) => records.push(record) },
    navigationSink: { emit: (record) => records.push(record) },
    timelineSink: { emit: (record) => records.push(record) },
    resolveComponent,
  });
  collectors.install();
  collectors.dispose();

  // Aggregate child lifecycles are private so installation stays atomic and terminal.
  // @ts-expect-error BrowserCollectors does not expose child collector instances.
  collectors.errors;
  // @ts-expect-error BrowserCollectors does not expose child collector instances.
  collectors.network;
  // @ts-expect-error BrowserCollectors does not expose child collector instances.
  collectors.interactions;
  // @ts-expect-error BrowserCollectors does not expose child collector instances.
  collectors.navigation;
}

void consumeRuntimeBrowser;
