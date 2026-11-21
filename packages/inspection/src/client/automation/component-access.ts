/** Console-friendly one-shot component reads and operations over the original Client leases. */
import type { ComponentIndexRecord, ComponentOperation, SerializedValue } from "@dancingai/inspection-contracts/values";
import type { DebugToolsInstance } from "../client-install-options.js";
import type { ClientLocalComponentsSnapshot } from "../identity/local-component-contract.js";
import type {
  ClientComponentAutomationLease,
  ComponentAutomationAuthority,
  ComponentAutomationDiscovery,
  ComponentAutomationInvocation,
  ComponentAutomationResolution,
  ComponentAutomationTargetInput,
} from "./component-automation-contract.js";

type TargetFailure = Exclude<ComponentAutomationResolution, { status: "resolved" }>;
type DiscoveryFailure = Exclude<ComponentAutomationDiscovery, { status: "discovered" }>;

export type ClientComponentStateRead =
  | TargetFailure
  | Awaited<ReturnType<ClientComponentAutomationLease["observe"]>>;

export type ClientComponentRecordRead =
  | TargetFailure
  | {
      readonly status: "found";
      readonly component: ComponentIndexRecord;
      readonly definitionGeneration: number;
      readonly indexGeneration: number;
    };

export type ClientComponentOperationsRead =
  | TargetFailure
  | DiscoveryFailure
  | {
      readonly status: "discovered";
      readonly operations: readonly ComponentOperation[];
      readonly revision: string;
    };

export type ClientComponentOperationSelector =
  | string
  | {
      readonly name?: string;
      readonly id?: string;
      readonly source?: ComponentOperation["source"];
    };

export interface ClientComponentInvokeOptions extends ComponentAutomationAuthority {
  readonly args?: readonly SerializedValue[];
  readonly confirmed?: boolean;
  readonly signal?: AbortSignal;
}

export type ClientComponentOperationCall =
  | TargetFailure
  | DiscoveryFailure
  | ComponentAutomationInvocation
  | {
      readonly status: "operation-not-found" | "operation-ambiguous";
      readonly matches: readonly ComponentOperation[];
    };

export interface ClientComponentAccess {
  /** Detached current producer snapshot; undefined when this Document cannot borrow identity. */
  list(): ClientLocalComponentsSnapshot | undefined;
  read(target: ComponentAutomationTargetInput): ClientComponentRecordRead;
  readState(target: ComponentAutomationTargetInput): Promise<ClientComponentStateRead>;
  /** Copied descriptors only; no one-use grants escape a disposed read lease. */
  discoverOperations(
    target: ComponentAutomationTargetInput,
  ): Promise<ClientComponentOperationsRead>;
  /** Freshly resolve and discover, select exactly one operation, and invoke its grant once. */
  invokeOperation(
    target: ComponentAutomationTargetInput,
    operation: ClientComponentOperationSelector,
    options: ClientComponentInvokeOptions,
  ): Promise<ClientComponentOperationCall>;
}

type Borrower = Pick<DebugToolsInstance, "acquireLocalComponents" | "acquireComponentAutomation">;
const absent = { status: "unsupported", reason: "component-automation-unavailable" } as const;

function selectOperation(
  selector: ClientComponentOperationSelector,
  operation: ComponentOperation,
): boolean {
  if (typeof selector === "string") return operation.name === selector;
  return (
    (selector.name === undefined || operation.name === selector.name) &&
    (selector.id === undefined || operation.id === selector.id) &&
    (selector.source === undefined || operation.source === selector.source)
  );
}

function validSelector(selector: ClientComponentOperationSelector): boolean {
  if (typeof selector === "string") return selector.length > 0;
  if (selector === null || typeof selector !== "object") return false;
  const fields = [selector.name, selector.id, selector.source];
  return (
    fields.some((field) => field !== undefined) &&
    fields.every((field) => field === undefined || (typeof field === "string" && field.length > 0))
  );
}

/** No retained state: every call borrows and releases the original same-Document producer. */
export function createClientComponentAccess(borrower: Borrower): ClientComponentAccess {
  const currentDocument = () => globalThis.document;
  const borrow = (initiator: ComponentAutomationAuthority["initiator"]) => {
    const document = currentDocument();
    return document === undefined
      ? undefined
      : borrower.acquireComponentAutomation(document, { initiator });
  };
  return {
    list() {
      const document = currentDocument();
      if (document === undefined) return undefined;
      const lease = borrower.acquireLocalComponents(document);
      if (!lease) return undefined;
      try {
        return lease.getSnapshot();
      } finally {
        lease.dispose();
      }
    },
    read(target) {
      const lease = borrow("human");
      if (!lease) return absent;
      try {
        const resolution = lease.resolve(target);
        return resolution.status === "resolved"
          ? {
              status: "found",
              component: resolution.handle.component,
              definitionGeneration: resolution.handle.definitionGeneration,
              indexGeneration: resolution.handle.indexGeneration,
            }
          : resolution;
      } finally {
        lease.dispose();
      }
    },
    async readState(target) {
      const lease = borrow("human");
      if (!lease) return absent;
      try {
        const resolution = lease.resolve(target);
        return resolution.status === "resolved"
          ? await lease.observe(resolution.handle)
          : resolution;
      } finally {
        lease.dispose();
      }
    },
    async discoverOperations(target) {
      const lease = borrow("human");
      if (!lease) return absent;
      try {
        const resolution = lease.resolve(target);
        if (resolution.status !== "resolved") return resolution;
        const discovery = await lease.discover(resolution.handle);
        if (discovery.status !== "discovered") return discovery;
        return {
          status: "discovered",
          revision: discovery.result.revision,
          operations: discovery.operations.map(({ descriptor }) => descriptor),
        };
      } finally {
        lease.dispose();
      }
    },
    async invokeOperation(target, selector, options) {
      if (!validSelector(selector))
        return { status: "unsupported", reason: "invalid-operation-selector" };
      if (!options || !["human", "ai", "replay"].includes(options.initiator)) {
        return { status: "unsupported", reason: "invalid-initiator" };
      }
      const lease = borrow(options.initiator);
      if (!lease) return absent;
      try {
        const resolution = lease.resolve(target);
        if (resolution.status !== "resolved") return resolution;
        const discovery = await lease.discover(resolution.handle);
        if (discovery.status !== "discovered") return discovery;
        const matches = discovery.operations.filter(({ descriptor }) =>
          selectOperation(selector, descriptor),
        );
        const operation = matches[0];
        if (matches.length !== 1 || operation === undefined) {
          return {
            status: matches.length === 0 ? "operation-not-found" : "operation-ambiguous",
            matches: matches.map(({ descriptor }) => descriptor),
          };
        }
        if (options.signal?.aborted) return { status: "cancelled", reason: "query-aborted" };
        return await lease.invoke(operation, {
          ...(options.args === undefined ? {} : { args: options.args }),
          ...(options.confirmed === undefined ? {} : { confirmed: options.confirmed }),
          ...(options.signal === undefined ? {} : { signal: options.signal }),
        });
      } finally {
        lease.dispose();
      }
    },
  };
}
