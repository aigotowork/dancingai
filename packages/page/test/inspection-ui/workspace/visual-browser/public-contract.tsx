/** @aiPurpose Compile a real caller exclusively against emitted public declarations. */
import type { RuntimeSession } from "@dancingai/inspection-contracts/protocol";
import type { DevtoolsTransport } from "@dancingai/api/inspection/transport";
import { createVisualWorkspace, type VisualWorkspace } from "@dancingai/inspection-page/inspection-ui/workspace/visual";
import { VisualPanel, AnomaliesPanel, ComparisonPanel } from "@dancingai/inspection-page/inspection-ui/workspace/react";
export function publicConsumer(
  session: RuntimeSession,
  transport: DevtoolsTransport,
): { feature: VisualWorkspace; scene: React.ReactNode } {
  const feature = createVisualWorkspace({
    session,
    transport,
    componentId: "component_example",
    capabilities: ["visual-context", "visual-anomalies", "visual-comparison"],
  });
  const viewModel = feature.getView(),
    commands = feature.commands;
  return {
    feature,
    scene: (
      <>
        <VisualPanel commands={commands} viewModel={viewModel} />
        <AnomaliesPanel commands={commands} viewModel={viewModel} />
        <ComparisonPanel commands={commands} viewModel={viewModel} state={feature.getState()} />
      </>
    ),
  };
}
