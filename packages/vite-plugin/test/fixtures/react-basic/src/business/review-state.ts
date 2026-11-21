import type { WorkItem } from "./WorkItemList";

export type ReviewRisk = "Low" | "Medium" | "High";
export type ReviewOutcome = "Draft" | "Committed";

interface ReviewDependency {
  code: string;
  related?: ReviewDependency;
}

export interface ReviewEnvelope {
  accessToken: string;
  dependency: ReviewDependency;
  evidence: string[];
}

export interface ReviewState {
  envelope: ReviewEnvelope;
  note: string;
  outcome: ReviewOutcome;
  risk: ReviewRisk;
}

export type ReviewAction =
  | { type: "commit" }
  | { type: "edit-note"; note: string }
  | { type: "reset"; item: WorkItem }
  | { type: "set-risk"; risk: ReviewRisk };

const INITIAL_NOTES: Readonly<Record<string, string>> = {
  "confirm-source": "Verify that every selected component resolves to an editable source line.",
  "trace-connection": "Confirm that the browser runtime and local server keep one stable session.",
};

export function createInitialReviewState(item: WorkItem): ReviewState {
  return {
    envelope: createReviewEnvelope(item),
    note: INITIAL_NOTES[item.id] ?? `Review ${item.title.toLowerCase()} before release.`,
    outcome: "Draft",
    risk: item.status === "Queued" ? "Medium" : "Low",
  };
}

export function reviewReducer(state: ReviewState, action: ReviewAction): ReviewState {
  switch (action.type) {
    case "commit":
      return { ...state, outcome: "Committed" };
    case "edit-note":
      return { ...state, note: action.note, outcome: "Draft" };
    case "reset":
      return createInitialReviewState(action.item);
    case "set-risk":
      return { ...state, risk: action.risk, outcome: "Draft" };
    default: {
      const exhaustiveAction: never = action;
      return exhaustiveAction;
    }
  }
}

function createReviewEnvelope(item: WorkItem): ReviewEnvelope {
  const primary: ReviewDependency = { code: `${item.id}:primary` };
  const dependency: ReviewDependency = { code: `${item.id}:dependency`, related: primary };
  primary.related = dependency;

  return {
    accessToken: `local-review-${item.id}-token`,
    dependency: primary,
    evidence: Array.from({ length: 60 }, (_, index) => `${item.id}:check-${index + 1}`),
  };
}
