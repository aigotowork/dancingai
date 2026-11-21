/** @aiPurpose Independently compose built public visual commands and panels with explicit host admission. */
import { useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { createVisualWorkspace } from "@dancingai/inspection-page/inspection-ui/workspace/visual";
import {
  VisualPanel,
  AnomaliesPanel,
  ComparisonPanel,
  ISSUE_WORKSPACE_STYLES,
  VISUAL_WORKSPACE_STYLES,
} from "@dancingai/inspection-page/inspection-ui/workspace/react";
import {
  DAI_DESIGN_SYSTEM_STYLES,
  DAI_REACT_FOUNDATION_STYLES,
} from "@dancingai/inspection-page/inspection-ui/presentation/foundation";
import { createBrowserDevtoolsTransport } from "@dancingai/api/inspection/transport";

const input = await (await fetch("./input.json")).json();
const transport = createBrowserDevtoolsTransport({ url: input.url });
await transport.connect();
let delayed: (() => void) | undefined;
let delayNext = false;
const borrowed = {
  async request(params: Parameters<typeof transport.request>[0]) {
    const result = await transport.request(params);
    if (delayNext) {
      delayNext = false;
      await new Promise<void>((resolve) => {
        delayed = resolve;
      });
    }
    return result;
  },
};
const feature = createVisualWorkspace({
  session: input.session,
  componentId: input.component.id,
  capabilities: input.capabilities,
  transport: borrowed,
});
function Scene() {
  const viewModel = useSyncExternalStore(feature.subscribe, feature.getView);
  return (
    <main data-dai-surface="visual" style={{ padding: 24, maxWidth: 1100, margin: "auto" }}>
      <style>
        {DAI_DESIGN_SYSTEM_STYLES +
          DAI_REACT_FOUNDATION_STYLES +
          ISSUE_WORKSPACE_STYLES +
          VISUAL_WORKSPACE_STYLES}
      </style>
      <h1>Independent visual evidence</h1>
      <section aria-label="Visual evidence">
        <VisualPanel commands={feature.commands} viewModel={viewModel} />
      </section>
      <section aria-label="Measured anomalies">
        <h2>Measured anomalies</h2>
        <AnomaliesPanel commands={feature.commands} viewModel={viewModel} />
      </section>
      <section aria-label="Before and after">
        <h2>Before and after</h2>
        <ComparisonPanel
          commands={feature.commands}
          state={feature.getState()}
          viewModel={viewModel}
        />
      </section>
    </main>
  );
}
const root = createRoot(document.getElementById("root")!);
root.render(<Scene />);
Object.assign(globalThis, {
  visualFixture: {
    feature,
    transport,
    input,
    delay() {
      delayNext = true;
    },
    get delayed() {
      return delayed !== undefined;
    },
    release() {
      const resume = delayed;
      delayed = undefined;
      resume?.();
    },
    dispose() {
      root.unmount();
      feature.dispose();
    },
  },
});
addEventListener(
  "pagehide",
  () => {
    root.unmount();
    feature.dispose();
    transport.dispose();
  },
  { once: true },
);
