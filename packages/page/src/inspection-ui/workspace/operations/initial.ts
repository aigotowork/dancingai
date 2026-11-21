import type { DevtoolsOperationState } from "./model.js";
export function emptyOperationState(status: "idle" | "disconnected"): DevtoolsOperationState {
  return {
    discovery: { status },
    selectedOperationId: null,
    forms: Object.freeze({}),
    execution: { status: "idle" },
    traces: { status },
  };
}
