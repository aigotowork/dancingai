/** Independent host: read admission and write admission are explicit separate bindings. */
import { createBrowserDevtoolsTransport } from "@dancingai/inspection-client-transport";
import { DAI_DESIGN_SYSTEM_STYLES, DAI_REACT_FOUNDATION_STYLES } from "@dancingai/inspection-page-ui/foundation";
import { createIssueWorkspaceReader } from "@dancingai/inspection-workspace";
import { createIssueResolutionAction, createInitialIssueResolution } from "@dancingai/inspection-workspace/resolution";
import { IssueWorkbench, IssueResolution, IssueResolutionRecovery, ISSUE_WORKSPACE_STYLES } from "@dancingai/inspection-workspace/react";
import { RPC_METHODS } from "@dancingai/protocol";
import React, { useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import input from "./input.json";
const transport = createBrowserDevtoolsTransport({ url: input.url, requestTimeoutMs: 3000 });
await transport.connect();
const requests = [], request = transport.request.bind(transport);
let responseMode = "normal", release, authority = {}, admitted = true, state = createInitialIssueResolution();
const listeners = new Set(), hosts = new Set();
const notify = () => listeners.forEach(l => l());
const changed = () => { hosts.forEach(l => l()); notify(); };
transport.request = async value => {
  requests.push(value);
  const result = await request(value);
  if (value.method === RPC_METHODS.resolveIssue) {
    if (responseMode === "lost") { responseMode = "normal"; throw new Error("Controlled lost response after Server commit"); }
    if (responseMode === "delayed") { responseMode = "normal"; return new Promise(resolve => { release = () => resolve(result); }); }
  }
  return result;
};
const reader = createIssueWorkspaceReader({
  session: input.session, capabilities: input.capabilities, transport,
  readLiveSessionIds: async () => [input.session.id], refreshReadiness: async () => {},
});
const unsubReader = reader.subscribe(changed);
const action = createIssueResolutionAction({
  transport, getAdmission: () => {
    const issue = reader.getView().issues.record;
    return admitted && transport.getConnectionSnapshot().status === "connected" && issue ? { authority, issue } : null;
  },
  subscribeHost: listener => { hosts.add(listener); return () => hosts.delete(listener); },
  state: { get: () => state, set: value => { state = value; notify(); } },
  nextMutationId: () => crypto.randomUUID(),
  refreshCurrent: async isCurrent => { if (!isCurrent()) return; await reader.commands.refreshIssues(); if (isCurrent()) await reader.commands.refreshIssueTrace(); },
});
const unsubConnection = transport.subscribeConnection(snapshot => {
  if (snapshot.status !== "connected") { admitted = false; authority = {}; changed(); }
});
function Note({ issue }) {
  const [note, onNote] = useState("");
  return <IssueResolution issue={issue} commands={action} resolution={state} note={note} onNote={onNote} />;
}
function App() {
  const view = useSyncExternalStore(reader.subscribe, reader.getView);
  const resolution = useSyncExternalStore(listener => { listeners.add(listener); return () => listeners.delete(listener); }, () => state);
  return <main data-dai-surface="standalone">
    <style>{DAI_DESIGN_SYSTEM_STYLES + DAI_REACT_FOUNDATION_STYLES + ISSUE_WORKSPACE_STYLES}</style>
    <h1>Independent admitted Inspection decisions</h1>
    <IssueResolutionRecovery resolution={resolution} commands={action} />
    <IssueWorkbench state={reader.getState()} viewModel={view} commands={reader.commands} narrow={false} active components={[]}
      detailActions={view.issues.record && <Note key={view.issues.record.id} issue={view.issues.record} />} />
  </main>;
}
const root = createRoot(document.getElementById("root")); root.render(<App />);
function dispose() { root.unmount(); action.dispose(); unsubReader(); unsubConnection(); reader.dispose(); transport.dispose(); }
window.fixture = { reader, action, requests, getState: () => state,
  mode(value) { responseMode = value; }, release: () => release?.(),
  grant(value) { admitted = value; authority = {}; changed(); }, dispose };
await reader.commands.refreshIssues();
await reader.commands.selectIssue(input.issue.id);
addEventListener("pagehide", dispose, { once: true });
