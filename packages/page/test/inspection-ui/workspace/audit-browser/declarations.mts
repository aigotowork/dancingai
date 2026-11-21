/** Built public declarations with no V1 source aliases or private Console imports. */
import type { RuntimeSession } from "@dancingai/inspection-contracts/protocol";
import type { DevtoolsTransport } from "@dancingai/api/inspection/transport";
import { createAuditWorkspace, type AuditComponent } from "@dancingai/inspection-page/inspection-ui/workspace/audits";
import { AuditWorkspace, type AuditWorkspaceProps } from "@dancingai/inspection-page/inspection-ui/workspace/react";
declare const session: RuntimeSession, transport: DevtoolsTransport, component: AuditComponent;
const audit = createAuditWorkspace({
  session,
  transport,
  component,
  capabilities: [],
  refreshReadiness: async () => [],
  refreshIssues: async () => {},
  selectIssue: async () => {},
});
const props: AuditWorkspaceProps = {
  viewModel: audit.getView(),
  commands: audit.commands,
  onChooseComponent() {},
  onOpenIssue() {},
};
void AuditWorkspace;
void props;
audit.dispose();
