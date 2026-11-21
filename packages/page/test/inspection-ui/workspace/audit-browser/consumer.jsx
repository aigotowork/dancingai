/** Independent application: host admits one current target and owns transport/navigation. */
import React, { useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserDevtoolsTransport } from "@dancingai/inspection-client-transport";
import { createAuditWorkspace } from "@dancingai/inspection-workspace/audits";
import { createIssueWorkspaceReader } from "@dancingai/inspection-workspace";
import {
  AuditWorkspace,
  IssueWorkbench,
  AUDIT_WORKSPACE_STYLES,
  ISSUE_WORKSPACE_STYLES,
} from "@dancingai/inspection-workspace/react";
import {
  DAI_DESIGN_SYSTEM_STYLES,
  DAI_REACT_FOUNDATION_STYLES,
  Button,
} from "@dancingai/inspection-page-ui/foundation";
import { RPC_METHODS, isRuntimeSession } from "@dancingai/protocol";
import input from "./input.json";
const transport = createBrowserDevtoolsTransport({ url: input.url });
const requests = [],
  request = transport.request.bind(transport);
transport.request = async (value) => {
  requests.push(value);
  return request(value);
};
await transport.connect();
const reader = createIssueWorkspaceReader({
  session: input.session,
  capabilities: input.capabilities,
  transport,
  readLiveSessionIds: async () => {
    const result = await transport.request({ method: RPC_METHODS.serverListSessions });
    return result.sessions
      .filter((item) => isRuntimeSession(item) && item.projectId === input.session.projectId)
      .map((item) => item.id);
  },
  refreshReadiness: async () => {},
});
let openIssue = () => {};
const feature = createAuditWorkspace({
  session: input.session,
  component: input.component,
  capabilities: input.capabilities,
  transport,
  refreshReadiness: async () => {
    const info = await transport.request({
      method: RPC_METHODS.getRuntimeInfo,
      sessionId: input.session.id,
    });
    return info.capabilities;
  },
  refreshIssues: reader.commands.refreshIssues,
  selectIssue: async (id) => {
    await reader.commands.selectIssue(id);
    openIssue();
  },
});
function App() {
  const view = useSyncExternalStore(feature.subscribe, feature.getView),
    state = useSyncExternalStore(reader.subscribe, reader.getState),
    issueView = useSyncExternalStore(reader.subscribe, reader.getView);
  const [scene, setScene] = useState("audit");
  openIssue = () => setScene("issue");
  return (
    <main data-dai-surface="standalone">
      <style>
        {DAI_DESIGN_SYSTEM_STYLES +
          DAI_REACT_FOUNDATION_STYLES +
          ISSUE_WORKSPACE_STYLES +
          AUDIT_WORKSPACE_STYLES}
      </style>
      <div data-dai-portal-root="" />
      <h1>Payment review</h1>
      <p>Current target: {input.component.displayName}</p>
      <nav>
        <Button onClick={() => setScene("audit")}>Audit findings</Button>
        <Button onClick={() => setScene("issue")}>Saved Issue</Button>
      </nav>
      {scene === "audit" ? (
        <AuditWorkspace
          viewModel={view}
          commands={feature.commands}
          onChooseComponent={() => document.getElementById("target").focus()}
          onOpenIssue={async (id) => {
            await reader.commands.selectIssue(id);
            setScene("issue");
          }}
        />
      ) : (
        <IssueWorkbench
          state={state}
          viewModel={issueView}
          commands={reader.commands}
          narrow={innerWidth <= 760}
          active
          components={[input.component]}
        />
      )}
      <button id="target" onClick={() => feature.setComponent(input.component)}>
        Use current PaymentPanel
      </button>
    </main>
  );
}
const root = createRoot(document.getElementById("root"));
root.render(<App />);
const unsubscribe = transport.subscribeConnection((snapshot) => {
  if (snapshot.status !== "connected") feature.dispose();
});
const dispose = () => {
  root.unmount();
  unsubscribe();
  feature.dispose();
  reader.dispose();
  transport.dispose();
};
window.fixture = { feature, reader, transport, requests, dispose };
addEventListener("pagehide", dispose, { once: true });
