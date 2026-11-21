/** @aiPurpose Keep copied unknown operation facts outside a revoked investigation lifetime. */
import type { InvokeComponentOperationParams } from "@dancingai/inspection-contracts/protocol";

export interface UnknownOperation {
  readonly id: string;
  readonly instanceId: string;
  readonly projectId: string;
  readonly sessionId: string;
  readonly componentId: string;
  readonly componentName: string;
  readonly operationId: string;
  readonly attemptId: string;
  readonly observedAt: number;
  readonly reason: string;
  readonly request: Readonly<InvokeComponentOperationParams> | null;
}

/** @aiPurpose Retain original uncertain effects without adding request or replay authority.
 * @aiUsage Own one instance in the same project recovery scope as Review/Issue facts; dismiss only removes this local notice. */
export function createInvestigationRecovery() {
  let records: readonly UnknownOperation[] = [];
  const listeners = new Set<() => void>();
  const publish = () => { for (const listener of listeners) listener(); };
  return {
    getState: () => records,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    retain(record: UnknownOperation) {
      if (records.some(value => value.id === record.id)) return;
      records = [...records, Object.freeze({ ...record })];
      publish();
    },
    dismiss(id: string) {
      records = records.filter(value => value.id !== id);
      publish();
    },
  };
}
export type InvestigationRecovery = ReturnType<typeof createInvestigationRecovery>;
