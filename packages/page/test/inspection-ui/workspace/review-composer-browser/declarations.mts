import type { RuntimeSession } from "@dancingai/inspection-contracts/protocol";
import type { DevtoolsTransport } from "@dancingai/api/inspection/transport";
import {
  freezeReviewSubmission,
  isReviewSubmissionResult,
} from "@dancingai/inspection-page/inspection-ui/control/submission";
import { ReviewComposer } from "@dancingai/inspection-page/inspection-ui/workspace/react";
import { createReviewComposer } from "@dancingai/inspection-page/inspection-ui/workspace/review-composer";

declare const session: RuntimeSession, transport: DevtoolsTransport;
const feature = createReviewComposer({
  session,
  transport,
  selectedComponent: { id: "root", displayName: "Root" },
  capabilities: ["review-issues"],
  refreshIssues: async () => {},
  selectIssue: async () => {},
});
ReviewComposer({
  viewModel: feature.getView(),
  onOpenIssue() {},
  commands: {
    ...feature.commands,
    startReviewWithSelected: () => feature.commands.openReview(),
    startReviewRegion: () => feature.commands.openReview(null),
    refreshIssues: async () => {},
  },
});
void freezeReviewSubmission;
void isReviewSubmissionResult;
feature.dispose();
