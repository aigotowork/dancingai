import { createBrowserDevtoolsTransport } from "@dancingai/inspection-client-transport";
import {
  DAI_DESIGN_SYSTEM_STYLES,
  DAI_REACT_FOUNDATION_STYLES,
} from "@dancingai/inspection-page-ui/foundation";
import { createOperationWorkspace } from "@dancingai/inspection-workspace/operations";
import {
  ISSUE_WORKSPACE_STYLES,
  OPERATION_WORKSPACE_STYLES,
  OperationWorkspace,
} from "@dancingai/inspection-workspace/react";
import React, { useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import input from "./input.json";

const transport = createBrowserDevtoolsTransport({ url: input.url });
const requests = [],
  request = transport.request.bind(transport);
transport.request = async (value) => {
  requests.push(value);
  return request(value);
};
await transport.connect();
const feature = createOperationWorkspace({
  transport,
  session: input.session,
  componentId: input.component.id,
  capabilities: input.capabilities,
});
function App() {
  const view = useSyncExternalStore(feature.subscribe, feature.getView);
  return (
    <main data-dai-surface="standalone">
      <style>
        {DAI_DESIGN_SYSTEM_STYLES +
          DAI_REACT_FOUNDATION_STYLES +
          ISSUE_WORKSPACE_STYLES +
          OPERATION_WORKSPACE_STYLES}
      </style>
      <h1>Disposable counter operations</h1>
      <p>Current target: {input.component.displayName}</p>
      <OperationWorkspace viewModel={view} commands={feature.commands} />
    </main>
  );
}
const root = createRoot(document.getElementById("root"));
root.render(<App />);
const unsubscribe = transport.subscribeConnection((snapshot) => {
  if (snapshot.status !== "connected") feature.dispose();
});
function dispose() {
  root.unmount();
  unsubscribe();
  feature.dispose();
  transport.dispose();
}
window.fixture = { feature, transport, requests, dispose };
addEventListener("pagehide", dispose, { once: true });
