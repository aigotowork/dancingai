import { isRuntimeSession, RPC_METHODS } from "@dancingai/protocol";
import { createBrowserDevtoolsTransport } from "@dancingai/inspection-client-transport";
import {
  Button,
  DAI_DESIGN_SYSTEM_STYLES,
  DAI_REACT_FOUNDATION_STYLES,
} from "@dancingai/inspection-page-ui/foundation";
import { createIssueWorkspaceReader } from "@dancingai/inspection-workspace";
import {
  ISSUE_WORKSPACE_STYLES,
  IssueWorkbench,
  REVIEW_COMPOSER_STYLES,
  ReviewComposer,
} from "@dancingai/inspection-workspace/react";
import { createReviewComposer } from "@dancingai/inspection-workspace/review-composer";
import { useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import input from "./input.json";

const transport = createBrowserDevtoolsTransport({ url: input.url });
const requests = [],
  receipts = [],
  request = transport.request.bind(transport);
let dropNext = false;
transport.request = async (value) => {
  requests.push(value);
  const result = await request(value);
  if (value.method === RPC_METHODS.createReviewIssue) {
    receipts.push(result);
    if (dropNext) {
      dropNext = false;
      throw new Error("Controlled lost reply after actual Runtime creation");
    }
  }
  return result;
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
const feature = createReviewComposer({
  session: input.session,
  selectedComponent: input.component,
  capabilities: input.capabilities,
  transport,
  refreshIssues: reader.commands.refreshIssues,
  selectIssue: reader.commands.selectIssue,
});
function App() {
  const view = useSyncExternalStore(feature.subscribe, feature.getView),
    state = useSyncExternalStore(reader.subscribe, reader.getState),
    issueView = useSyncExternalStore(reader.subscribe, reader.getView);
  const [scene, setScene] = useState("compose");
  return (
    <main data-dai-surface="standalone">
      <style>
        {DAI_DESIGN_SYSTEM_STYLES +
          DAI_REACT_FOUNDATION_STYLES +
          ISSUE_WORKSPACE_STYLES +
          REVIEW_COMPOSER_STYLES}
      </style>
      <h1>Disposable Review host</h1>
      <nav>
        <Button onClick={() => setScene("compose")}>Compose Review</Button>
        <Button onClick={() => setScene("issue")}>Saved Issue</Button>
        <Button onClick={() => feature.setSelectedComponent(input.other)}>
          Select other component
        </Button>
      </nav>
      {scene === "compose" ? (
        <ReviewComposer
          viewModel={view}
          onOpenIssue={async (id) => {
            await reader.commands.selectIssue(id);
            setScene("issue");
          }}
          commands={{
            ...feature.commands,
            startReviewWithSelected: () => feature.commands.openReview(),
            startReviewRegion: () => feature.commands.openReview(null),
            refreshIssues: reader.commands.refreshIssues,
          }}
        />
      ) : (
        <IssueWorkbench
          state={state}
          viewModel={issueView}
          commands={reader.commands}
          narrow={innerWidth <= 760}
          active
          components={[input.component, input.other]}
        />
      )}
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
  reader.dispose();
  transport.dispose();
}
window.fixture = {
  feature,
  reader,
  transport,
  requests,
  receipts,
  dropNext: () => {
    dropNext = true;
  },
  dispose,
};
addEventListener("pagehide", dispose, { once: true });
