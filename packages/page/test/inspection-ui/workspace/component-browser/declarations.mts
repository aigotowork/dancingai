/** Built public component contracts; strict NodeNext consumer without private source aliases. */
import type { RuntimeInfo, RuntimeSession } from "@dancingai/inspection-contracts/protocol";
import type { DevtoolsTransport } from "@dancingai/api/inspection/transport";
import {
  type ComponentReadContext,
  createComponentReadCommands,
  createComponentWorkspaceReader,
} from "@dancingai/inspection-page/inspection-ui/workspace/components";
import {
  ComponentWorkspace,
  type ComponentWorkspaceProps,
} from "@dancingai/inspection-page/inspection-ui/workspace/react";

declare const session: RuntimeSession,
  runtimeInfo: RuntimeInfo,
  transport: DevtoolsTransport,
  context: ComponentReadContext;
const reader = createComponentWorkspaceReader({
  session,
  runtimeInfo,
  transport,
  limit: 50,
  isCurrent: () => true,
});
const props: ComponentWorkspaceProps = { reader, narrow: true };
void props;
void ComponentWorkspace;
void createComponentReadCommands(context);
await reader.commands.refreshComponents();
await reader.commands.expandComponent("component_id");
await reader.commands.expandComponent("component_id", { refresh: true });
await reader.commands.selectComponent("component_id");
await reader.commands.refreshComponentState();
reader.dispose();
