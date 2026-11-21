/** @aiPurpose Define development-only semantic targets and explicit local operation authority. */
import type {
  ComponentOperationInvokeResult,
  ComponentOperationQueryResult,
  ComponentStateQueryResult,
  OperationInitiator,
} from "../../runtime/core/index.js";
import type { ComponentIndexRecord, ComponentOperation, SerializedValue } from "@dancingai/inspection-contracts/values";
import type { ClientLocalComponentsLease } from "../identity/local-component-contract.js";

/** @aiPurpose Describe intent without resolving a mounted instance. @aiUsage Match exact meta.name and optional metadata/key, within a uniquely resolved semantic ancestor. */
export type ComponentAutomationTargetInput =
  | ComponentAutomationSemanticTarget
  | ComponentAutomationIdTarget;

/** An exact mounted ID from the current committed component list, not a display-name guess. */
export interface ComponentAutomationIdTarget {
  readonly componentId: string;
  readonly name?: never;
  readonly scope?: never;
}

export type ComponentAutomationSemanticTarget = ComponentAutomationTarget;

export interface ComponentAutomationTarget {
  readonly name: string;
  readonly domain?: string;
  readonly role?: string;
  /** Exact React key in this component's locator segment, never a sibling ordinal. */
  readonly key?: string;
  readonly scope?: ComponentAutomationTarget;
  /** Author-owned static explanation; never a matching condition. */
  readonly description?: string;
}

/** @aiPurpose Bind explicit component-operation authority separately from read-only DOM observation. @aiUsage Core still owns safety, argument validation, confirmation, execution and trace. */
export interface ComponentAutomationAuthority {
  readonly initiator: OperationInitiator;
}

/** @aiPurpose Expose copied identity evidence for one current capture. @aiUsage Keep this exact object in the acquiring realm; copies, foreign leases and later generations have no authority. */
export interface ComponentAutomationHandle<
  Target extends ComponentAutomationTargetInput = ComponentAutomationTarget,
> {
  readonly component: ComponentIndexRecord;
  readonly target: Target;
  readonly definitionGeneration: number;
  readonly indexGeneration: number;
}

export type ComponentAutomationUnavailable = {
  readonly status: "stale" | "revoked" | "unsupported" | "cancelled";
  readonly reason: string;
};

export type ComponentAutomationResolution<
  Target extends ComponentAutomationTargetInput = ComponentAutomationTarget,
> =
  | { readonly status: "resolved"; readonly handle: ComponentAutomationHandle<Target> }
  | {
      readonly status: "pending" | "not-found" | "ambiguous";
      readonly reason: string;
      readonly matches: readonly ComponentIndexRecord[];
    }
  | ComponentAutomationUnavailable;

/** @aiPurpose Lend a single invocation from canonical Core discovery. @aiUsage Select by descriptor.name/id, require unique matches, and pass this original object to invoke once. */
export interface ComponentAutomationOperation {
  readonly descriptor: ComponentOperation;
  readonly discoveryRevision: string;
}

export type ComponentAutomationDiscovery =
  | {
      readonly status: "discovered";
      readonly result: Extract<ComponentOperationQueryResult, { status: "found" }>;
      readonly operations: readonly ComponentAutomationOperation[];
    }
  | {
      readonly status: "unavailable";
      readonly result: Exclude<ComponentOperationQueryResult, { status: "found" }>;
    }
  | ComponentAutomationUnavailable;

export type ComponentAutomationInvocation =
  | {
      readonly status: "completed";
      readonly result: ComponentOperationInvokeResult;
      readonly current: boolean;
    }
  | { readonly status: "unknown" | "used"; readonly reason: string }
  | ComponentAutomationUnavailable;

/** @aiPurpose Borrow the installed producer and Core services without creating a runner or input driver. @aiUsage Dispose on host unmount; browser input remains a separate real browser-driver action. */
export interface ClientComponentAutomationLease {
  readonly document: Document;
  resolve<Target extends ComponentAutomationTargetInput>(
    target: Target,
  ): ComponentAutomationResolution<Target>;
  /** Only pending/not-found queries wait. Ambiguity, unsupported and revocation return immediately. */
  waitFor<Target extends ComponentAutomationTargetInput>(
    target: Target,
    options: { readonly timeoutMs: number; readonly signal?: AbortSignal },
  ): Promise<ComponentAutomationResolution<Target>>;
  discover(
    handle: ComponentAutomationHandle<ComponentAutomationTargetInput>,
  ): Promise<ComponentAutomationDiscovery>;
  observe(handle: ComponentAutomationHandle<ComponentAutomationTargetInput>): Promise<
    | {
        readonly status: "observed";
        readonly result: ComponentStateQueryResult;
        readonly sampledAt: number;
      }
    | ComponentAutomationUnavailable
  >;
  /** Synchronous observation only; DOM handles cannot escape or authorize browser input. */
  withDomRoots(
    handle: ComponentAutomationHandle<ComponentAutomationTargetInput>,
    visit: (root: Element) => void,
  ):
    | ReturnType<ClientLocalComponentsLease["withComponentDomRoots"]>
    | ComponentAutomationUnavailable;
  /** One attempt per operation object. No relocalization, retries or inferred confirmation. */
  invoke(
    operation: ComponentAutomationOperation,
    options?: {
      readonly args?: readonly SerializedValue[];
      readonly confirmed?: boolean;
      readonly signal?: AbortSignal;
    },
  ): Promise<ComponentAutomationInvocation>;
  dispose(): void;
}
