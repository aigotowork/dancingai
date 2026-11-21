import type {
  RpcContractMethod,
  RpcErrorCode,
  RpcEvent,
  RpcMethodParams,
} from "@dancingai/inspection-contracts/protocol";
import type {
  DevtoolsAuthenticatedAuthority,
  DevtoolsAuthenticationFailureReason,
} from "./authentication/contracts.js";

export type DevtoolsConnectionStatus = "disconnected" | "connecting" | "connected";

export type DevtoolsTransportErrorCode = RpcErrorCode | "TRANSPORT_ERROR";

export type DevtoolsTransportFailureProvenance =
  | "transport"
  | "remote-protocol"
  | "request-validation";

export type DevtoolsTransportFailureStage =
  | "connect"
  | "send"
  | "timeout"
  | "close"
  | "decode"
  | "remote-rejection"
  | "request"
  | "authentication"
  | "cancel";

export interface DevtoolsTransportFailure {
  readonly code: DevtoolsTransportErrorCode;
  readonly message: string;
  readonly provenance?: DevtoolsTransportFailureProvenance;
  readonly stage?: DevtoolsTransportFailureStage;
  readonly authenticationReason?: DevtoolsAuthenticationFailureReason;
}

export interface DevtoolsConnectionSnapshot {
  readonly status: DevtoolsConnectionStatus;
  readonly failure: DevtoolsTransportFailure | null;
  /** Omitted in legacy mode; null until authenticated and after authority withdrawal. */
  readonly authentication?: DevtoolsAuthenticatedAuthority | null;
}

/**
 * @aiPurpose Bind raw request parameters to the canonical Protocol method contract.
 * @aiUsage Infer M from method; domain validation still checks required parameters at runtime.
 */
export interface DevtoolsTransportRequest<M extends RpcContractMethod = RpcContractMethod> {
  readonly method: M;
  readonly params?: RpcMethodParams<NoInfer<M>>;
  readonly sessionId?: string;
}

export interface DevtoolsRequestOptions {
  /** Only strict component inventory supports cancellation; settlement remains remote-owned. */
  readonly signal?: AbortSignal;
}

export type DevtoolsTransportUnsubscribe = () => void;

/**
 * @aiPurpose Expose host-neutral RPC transport without claiming validated domain results.
 * @aiUsage Guard each unknown result and its request/session correlation before consumption.
 */
export interface DevtoolsTransport {
  /** This port speaks the explicit scoped wire extension; it does not prove Server support or remote settlement. */
  readonly inventoryCancellation?: "scoped-v1";
  getConnectionSnapshot(): DevtoolsConnectionSnapshot;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  request<M extends RpcContractMethod>(
    request: DevtoolsTransportRequest<M>,
    options?: DevtoolsRequestOptions,
  ): Promise<unknown>;
  subscribeConnection(
    listener: (snapshot: DevtoolsConnectionSnapshot) => void,
  ): DevtoolsTransportUnsubscribe;
  subscribeEvents(listener: (event: RpcEvent) => void): DevtoolsTransportUnsubscribe;
}

export class DevtoolsTransportError extends Error {
  readonly failure: Readonly<DevtoolsTransportFailure>;
  readonly code: DevtoolsTransportErrorCode;
  readonly provenance: DevtoolsTransportFailureProvenance;
  readonly stage: DevtoolsTransportFailureStage | undefined;

  constructor(failure: DevtoolsTransportFailure) {
    super(failure.message);
    this.name = "DevtoolsTransportError";
    this.failure = Object.freeze({ ...failure });
    this.code = failure.code;
    this.provenance = failure.provenance ?? "transport";
    this.stage = failure.stage;
  }
}
