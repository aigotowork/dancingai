import type { RuntimeSession } from "@dancingai/inspection-contracts/protocol";
import type { DevtoolsTransport } from "@dancingai/api/inspection/transport";
import { createOperationWorkspace } from "@dancingai/inspection-page/inspection-ui/workspace/operations";
import {
  type OperationPresentationCommands,
  OperationWorkspace,
} from "@dancingai/inspection-page/inspection-ui/workspace/react";

declare const session: RuntimeSession, transport: DevtoolsTransport;
const feature = createOperationWorkspace({
  session,
  transport,
  componentId: "mounted",
  capabilities: ["component-operations"],
});
const commands: OperationPresentationCommands = feature.commands;
OperationWorkspace({ viewModel: feature.getView(), commands });
feature.setCapabilities([]);
feature.setComponent(null);
feature.dispose();
