/** @aiPurpose Compose canonical readers, fence target operations and retain original outcomes when leaving a target. */
import { createComponentWorkspaceReader } from "../components/reader.js";
import { createOperationWorkspace } from "../operations/workspace.js";
import type {
  InspectionInvestigation,
  InvestigationOperationRecord,
  InvestigationOptions,
  InvestigationSnapshot,
} from "./contracts.js";

/** @aiPurpose Bind explicit component investigation without acquiring transport, overlay, storage or Document authority.
 * @aiUsage Host supplies exact current admission, calls dispose synchronously on withdrawal, and retains this object while hidden when it needs in-memory outcomes. */
export function createInspectionInvestigation(
  options: InvestigationOptions,
): InspectionInvestigation {
  const transport: InvestigationOptions["transport"] = {
    async request(input) {
      assertCurrent();
      const result = await options.transport.request(input);
      assertCurrent();
      return result;
    },
  };
  const components = createComponentWorkspaceReader({ ...options, transport });
  const operations = createOperationWorkspace({
    session: options.session,
    componentId: null,
    capabilities: options.runtimeInfo.capabilities,
    transport,
  });
  const listeners = new Set<() => void>();
  let disposed = false;
  let transitioning = false;
  let selected: { id: string; label: string } | null = null;
  let missingComponent: string | null = null;
  let activity: readonly InvestigationOperationRecord[] = [];
  let snapshot = project();

  function project(): InvestigationSnapshot {
    return {
      available: !disposed,
      targetAvailable: !disposed && selected !== null,
      components: components.getState(),
      componentView: components.getView(),
      operationView: operations.getView(),
      activity,
    };
  }
  function publish() {
    if (transitioning) return;
    snapshot = project();
    for (const listener of listeners) listener();
  }
  function remember() {
    const execution = operations.getState().operations.execution;
    if (!selected || execution.status === "idle" || execution.status === "confirming") return;
    const record = {
      sessionId: options.session.id,
      componentId: selected.id,
      componentLabel: selected.label,
      operationLabel:
        operations.getView().operations.selected?.operation.name ?? execution.operationId,
      execution,
    };
    const index = activity.findIndex((item) => item.execution.attemptId === execution.attemptId);
    activity =
      index < 0
        ? [...activity, record]
        : activity.map((item, at) => (at === index ? record : item));
  }
  function interrupt() {
    if (operations.getState().operations.execution.status === "pending")
      operations.commands.cancelOperation();
    remember();
  }
  function assertCurrent() {
    if (disposed) throw new Error("Investigation admission was withdrawn");
    if (transitioning) throw new Error("Investigation target is changing");
    if (!options.isCurrent()) {
      dispose();
      throw new Error("Investigation admission was withdrawn");
    }
  }
  const unsubscribeOperations = operations.subscribe(() => {
    remember();
    publish();
  });
  const unsubscribeComponents = components.subscribe(() => {
    const state = components.getState();
    const missing =
      state.componentState.status === "ready" && state.componentState.data.status === "not-found";
    if (missing) missingComponent = state.selectedComponentId;
    if (missingComponent !== state.selectedComponentId) missingComponent = null;
    // Use the canonical reader identity; a reported missing mount stays revoked until selection changes.
    const current = missingComponent !== null ? null : components.getView().selectedComponent;
    if ((current?.id ?? null) !== (selected?.id ?? null)) {
      transitioning = true;
      interrupt();
      selected = current ? { id: current.id, label: current.displayName } : null;
      operations.setComponent(selected?.id ?? null);
      transitioning = false;
    }
    publish();
  });
  function dispose() {
    if (disposed) return;
    transitioning = true;
    disposed = true;
    interrupt();
    unsubscribeComponents();
    unsubscribeOperations();
    components.dispose();
    operations.dispose();
    transitioning = false;
    publish();
    listeners.clear();
  }
  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    components: {
      async refreshComponents(input) {
        assertCurrent();
        await components.commands.refreshComponents(input);
      },
      async expandComponent(id, input) {
        assertCurrent();
        await components.commands.expandComponent(id, input);
      },
      async selectComponent(id) {
        assertCurrent();
        await components.commands.selectComponent(id);
      },
      async refreshComponentState() {
        assertCurrent();
        await components.commands.refreshComponentState();
      },
    },
    operations: {
      async refreshOperations() {
        assertCurrent();
        await operations.commands.refreshOperations();
      },
      selectOperation(id) {
        assertCurrent();
        operations.commands.selectOperation(id);
      },
      updateOperationParameter(id, name, text) {
        assertCurrent();
        operations.commands.updateOperationParameter(id, name, text);
      },
      async requestOperation(id) {
        assertCurrent();
        await operations.commands.requestOperation(id);
      },
      async confirmOperation() {
        assertCurrent();
        await operations.commands.confirmOperation();
      },
      cancelOperation() {
        assertCurrent();
        operations.commands.cancelOperation();
      },
      async refreshOperationTraces(limit) {
        assertCurrent();
        await operations.commands.refreshOperationTraces(limit);
      },
    },
    dispose,
  };
}
