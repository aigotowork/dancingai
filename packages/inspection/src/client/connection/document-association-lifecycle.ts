import {
  DOCUMENT_ASSOCIATION_BRIDGE_VERSION,
  DOCUMENT_ASSOCIATION_CHALLENGE_TTL_MS,
  DOCUMENT_ASSOCIATION_MESSAGES,
  DOCUMENT_PROOF_RECEIPT_VERSION,
  type DocumentProofObservedReceipt,
  type EvidenceScope,
  isDocumentAssociationBridgeMessage,
  isDocumentAssociationChallengeCurrent,
  isDocumentProofObservedReceiptCurrent,
  isProveRuntimeDocumentParams,
  isProveRuntimeDocumentResult,
  type ProveRuntimeDocumentParams,
  type ProveRuntimeDocumentResult,
  RPC_METHODS,
} from "@dancingai/inspection-contracts/protocol";
import type { ComponentDebugBus } from "../../runtime/core/index.js";
import type { RuntimeRpcHandlerContext, RuntimeWsConnection } from "../../transport/index.js";
import type { ClientRuntimeReviewSessionLifecycle } from "../review/runtime-review-session-lifecycle.js";

const DEFAULT_MAX_OBSERVATIONS = 32;

/**
 * @aiPurpose Supply Client-owned session and document authorities for proof observation.
 * @aiUsage Assemble internally during installation; callbacks receive bounded copied receipts.
 */
export interface ClientDocumentAssociationLifecycleOptions {
  readonly bus: Pick<ComponentDebugBus, "registerRuntimeCapability">;
  readonly projectId: string;
  readonly sessions: ClientRuntimeReviewSessionLifecycle;
  readonly document?: Document;
  readonly window?: Window;
  readonly now?: () => number;
  readonly maxObservations?: number;
  /** Receives each newly observed, bounded receipt for page-host consumers. */
  readonly onObservedReceipt?: (receipt: DocumentProofObservedReceipt) => void;
}

/**
 * @aiPurpose Own bounded document observations and the current connection proof handler.
 * @aiUsage Activate once, bind each current connection, and dispose with the installation.
 */
export interface ClientDocumentAssociationLifecycle {
  activate(): unknown;
  bindConnection(connection: RuntimeWsConnection): void;
  consumeObservedReceipt(
    challenge: ProveRuntimeDocumentParams,
  ): DocumentProofObservedReceipt | undefined;
  unbindConnection(): unknown;
  dispose(): unknown;
}

interface Observation {
  readonly challengeId: string;
  readonly issuedAt: number;
  readonly documentEpoch: number;
  readonly sessionEpoch: number;
  readonly connectionEpoch: number;
  readonly expiresAt: number;
}

interface Binding {
  readonly connection: RuntimeWsConnection;
  readonly epoch: number;
  readonly unregister: Array<() => void>;
  readonly releases: Map<string, () => void>;
  unsubscribeLifecycle: () => void;
  terminal: boolean;
}

/**
 * @aiPurpose Compose document observation and single-use proof validation for Client.
 * @aiUsage Use internally with the installation session authority; dispose to remove listeners and observations.
 */
export function createClientDocumentAssociationLifecycle(
  options: ClientDocumentAssociationLifecycleOptions,
): ClientDocumentAssociationLifecycle {
  const document = options.document ?? globalThis.document;
  const window = options.window ?? document?.defaultView ?? globalThis.window;
  const maxObservations = normalizeCapacity(options.maxObservations);
  const observations = new Map<string, Observation>();
  const receipts = new Map<string, DocumentProofObservedReceipt>();
  const consumed = new Map<string, number>();
  const now = options.now ?? (() => Date.now());
  let active = false;
  let disposed = false;
  let documentEpoch = 0;
  let connectionEpoch = 0;
  let lastNow = 0;
  let binding: Binding | undefined;
  let cleanupListeners: Array<() => void> = [];

  const unsubscribeSessions = options.sessions.subscribe(() => {
    clearObservations();
    if (binding !== undefined && active) syncCapabilities(binding);
  });

  return { activate, bindConnection, consumeObservedReceipt, unbindConnection, dispose };

  function activate(): unknown {
    if (disposed) throw new Error("Cannot activate disposed document association lifecycle");
    if (active) return undefined;
    active = true;
    if (document === undefined || window === undefined) return undefined;
    if (
      typeof window.addEventListener !== "function" ||
      typeof window.removeEventListener !== "function"
    ) {
      return undefined;
    }
    const listeners: Array<() => void> = [];
    try {
      const receive = (event: MessageEvent): void => receiveBridgeMessage(event);
      const pagehide = (): void => resetDocumentEpoch();
      const pageshow = (): void => resetDocumentEpoch();
      window.addEventListener("message", receive);
      listeners.push(() => window.removeEventListener("message", receive));
      window.addEventListener("pagehide", pagehide);
      listeners.push(() => window.removeEventListener("pagehide", pagehide));
      window.addEventListener("pageshow", pageshow);
      listeners.push(() => window.removeEventListener("pageshow", pageshow));
      cleanupListeners = listeners;
      return undefined;
    } catch (error) {
      active = false;
      cleanupFunctions(listeners);
      return error;
    }
  }

  function bindConnection(connection: RuntimeWsConnection): void {
    if (disposed) throw new Error("Cannot bind disposed document association lifecycle");
    if (binding !== undefined) throw new Error("Document association connection is already bound");
    const epoch = ++connectionEpoch;
    const current: Binding = {
      connection,
      epoch,
      unregister: [],
      releases: new Map(),
      unsubscribeLifecycle: () => undefined,
      terminal: false,
    };
    binding = current;
    try {
      current.unsubscribeLifecycle = connection.subscribeLifecycle((lifecycle) => {
        if (!isCurrent(current) || lifecycle.state === "ready") return;
        current.terminal = true;
        clearObservations();
        cleanup(current);
      });
      if (active) registerBinding(current);
    } catch (error) {
      const cleanupError = unbindConnection();
      throw cleanupError ?? error;
    }
  }

  function registerBinding(current: Binding): void {
    try {
      current.unregister.push(
        current.connection.registerHandler(RPC_METHODS.proveRuntimeDocument, (input, context) =>
          proveRuntimeDocument(current, input, context),
        ),
      );
      syncCapabilities(current);
    } catch (error) {
      cleanup(current);
      throw error;
    }
  }

  function syncCapabilities(current: Binding): void {
    const session = options.sessions.getSnapshot();
    const desired: readonly string[] =
      !session.disposed && session.sessionId !== undefined
        ? [RPC_METHODS.proveRuntimeDocument]
        : [];
    for (const [name, release] of [...current.releases]) {
      if (desired.includes(name)) continue;
      current.releases.delete(name);
      release();
    }
    for (const name of desired) {
      if (current.releases.has(name)) continue;
      current.releases.set(name, options.bus.registerRuntimeCapability(name));
    }
  }

  function unbindConnection(): unknown {
    const current = binding;
    if (current === undefined) return undefined;
    binding = undefined;
    connectionEpoch += 1;
    current.terminal = true;
    clearObservations();
    return cleanup(current);
  }

  function dispose(): unknown {
    if (disposed) return undefined;
    disposed = true;
    active = false;
    unsubscribeSessions();
    clearObservations();
    const listenerError = cleanupFunctions(cleanupListeners);
    cleanupListeners = [];
    const bindingError = unbindConnection();
    return listenerError ?? bindingError;
  }

  function receiveBridgeMessage(event: MessageEvent): void {
    if (
      !active ||
      disposed ||
      binding === undefined ||
      document === undefined ||
      window === undefined
    )
      return;
    if (event.source !== window || event.origin !== readOrigin(window, document)) return;
    if (!isDocumentAssociationBridgeMessage(event.data)) return;
    if (event.data.type !== DOCUMENT_ASSOCIATION_MESSAGES.challenge) return;
    const session = options.sessions.getSnapshot();
    if (session.disposed || session.sessionId === undefined || !isCurrent(binding)) return;
    const timestamp = readNow();
    prune(timestamp);
    if (
      !isDocumentAssociationChallengeCurrent(
        { challengeId: event.data.challengeId, issuedAt: event.data.issuedAt },
        timestamp,
      )
    )
      return;
    if (observations.has(event.data.challengeId) || consumed.has(event.data.challengeId)) return;
    if (observations.size >= maxObservations) return;
    const observation: Observation = {
      challengeId: event.data.challengeId,
      issuedAt: event.data.issuedAt,
      documentEpoch,
      sessionEpoch: session.epoch,
      connectionEpoch: binding.epoch,
      expiresAt: event.data.issuedAt + DOCUMENT_ASSOCIATION_CHALLENGE_TTL_MS,
    };
    observations.set(observation.challengeId, observation);
    try {
      const origin = readOrigin(window, document);
      if (origin === undefined) {
        observations.delete(observation.challengeId);
        return;
      }
      const receipt: DocumentProofObservedReceipt = {
        version: DOCUMENT_PROOF_RECEIPT_VERSION,
        challengeId: observation.challengeId,
        issuedAt: observation.issuedAt,
        token: createReceiptToken(),
        generation: documentEpoch,
        origin,
        expiresAt: observation.expiresAt,
      };
      receipts.set(receipt.challengeId, receipt);
      try {
        options.onObservedReceipt?.(receipt);
      } catch {
        // Consumer failures must not change the canonical proof path.
      }
      window.postMessage(
        {
          type: DOCUMENT_ASSOCIATION_MESSAGES.observed,
          version: DOCUMENT_ASSOCIATION_BRIDGE_VERSION,
          challengeId: observation.challengeId,
          issuedAt: observation.issuedAt,
          receipt,
        },
        origin,
      );
    } catch {
      observations.delete(observation.challengeId);
      receipts.delete(observation.challengeId);
    }
  }

  function consumeObservedReceipt(
    challenge: ProveRuntimeDocumentParams,
  ): DocumentProofObservedReceipt | undefined {
    if (disposed || !isProveRuntimeDocumentParams(challenge) || binding === undefined)
      return undefined;
    const receipt = receipts.get(challenge.challengeId);
    const origin =
      window !== undefined && document !== undefined ? readOrigin(window, document) : undefined;
    if (
      receipt === undefined ||
      receipt.issuedAt !== challenge.issuedAt ||
      origin === undefined ||
      !isDocumentProofObservedReceiptCurrent(receipt, readNow(), documentEpoch, origin)
    ) {
      if (receipt !== undefined) receipts.delete(challenge.challengeId);
      return undefined;
    }
    receipts.delete(challenge.challengeId);
    return receipt;
  }

  function proveRuntimeDocument(
    current: Binding,
    input: unknown,
    _context: RuntimeRpcHandlerContext,
  ): ProveRuntimeDocumentResult {
    assertCurrent(current);
    if (!isProveRuntimeDocumentParams(input)) {
      throw new TypeError(`Invalid params for ${RPC_METHODS.proveRuntimeDocument}`);
    }
    const params: ProveRuntimeDocumentParams = input;
    const scope = requireScope(current);
    const timestamp = readNow();
    prune(timestamp);
    let result: ProveRuntimeDocumentResult;
    if (
      document === undefined ||
      window === undefined ||
      readOrigin(window, document) === undefined
    ) {
      result = unavailable(scope, params, "provider-unavailable");
    } else {
      const observation = observations.get(params.challengeId);
      if (
        observation === undefined ||
        observation.issuedAt !== params.issuedAt ||
        observation.documentEpoch !== documentEpoch ||
        observation.sessionEpoch !== options.sessions.getSnapshot().epoch ||
        observation.connectionEpoch !== current.epoch ||
        !isDocumentAssociationChallengeCurrent(
          observation === undefined
            ? { challengeId: "", issuedAt: 0 }
            : { challengeId: observation.challengeId, issuedAt: observation.issuedAt },
          timestamp,
        )
      ) {
        result = { status: "not-found", ...scope, ...params };
      } else {
        observations.delete(params.challengeId);
        consumed.set(params.challengeId, observation.expiresAt);
        result = { status: "matched", ...scope, ...params };
      }
    }
    assertCurrent(current);
    if (!isProveRuntimeDocumentResult(result, params, scope)) {
      throw new TypeError(`Invalid result for ${RPC_METHODS.proveRuntimeDocument}`);
    }
    return result;
  }

  function requireScope(current: Binding): EvidenceScope {
    assertCurrent(current);
    const session = options.sessions.getSnapshot();
    if (session.disposed || session.sessionId === undefined) {
      throw new Error("Runtime Review session is unavailable");
    }
    return { projectId: options.projectId, sessionId: session.sessionId };
  }

  function assertCurrent(current: Binding): void {
    if (disposed || binding !== current || current.epoch !== connectionEpoch || current.terminal) {
      throw new Error("Document proof request belongs to an inactive epoch");
    }
  }

  function isCurrent(current: Binding): boolean {
    return (
      !disposed && binding === current && current.epoch === connectionEpoch && !current.terminal
    );
  }

  function resetDocumentEpoch(): void {
    documentEpoch = nextEpoch(documentEpoch);
    clearObservations();
  }

  function clearObservations(): void {
    observations.clear();
    receipts.clear();
    consumed.clear();
  }

  function prune(timestamp: number): void {
    if (timestamp < lastNow) {
      documentEpoch = nextEpoch(documentEpoch);
      observations.clear();
    }
    lastNow = timestamp;
    for (const [challengeId, observation] of observations) {
      if (observation.expiresAt <= timestamp) observations.delete(challengeId);
    }
    for (const [challengeId, receipt] of receipts) {
      if (receipt.expiresAt <= timestamp) receipts.delete(challengeId);
    }
    for (const [challengeId, expiresAt] of consumed) {
      if (expiresAt <= timestamp) consumed.delete(challengeId);
    }
  }

  function readNow(): number {
    const timestamp = now();
    return Number.isSafeInteger(timestamp) && timestamp >= 0 ? timestamp : Date.now();
  }

  function readOrigin(currentWindow: Window, currentDocument: Document): string | undefined {
    const origin = currentWindow.location?.origin ?? currentDocument.location?.origin;
    return typeof origin === "string" && origin.length > 0 ? origin : undefined;
  }
}

function normalizeCapacity(value: number | undefined): number {
  return Number.isSafeInteger(value) && value !== undefined && value > 0
    ? value
    : DEFAULT_MAX_OBSERVATIONS;
}

function nextEpoch(epoch: number): number {
  return epoch >= Number.MAX_SAFE_INTEGER ? 1 : epoch + 1;
}

function createReceiptToken(): string {
  const cryptoSource = globalThis.crypto;
  if (typeof cryptoSource?.randomUUID === "function") return cryptoSource.randomUUID();
  const random = Math.random().toString(36).slice(2);
  return `${Date.now().toString(36)}-${random}`;
}

function unavailable(
  scope: EvidenceScope,
  params: ProveRuntimeDocumentParams,
  reason: "provider-unavailable" | "session-unavailable" | "disposed" | "stale-generation",
): ProveRuntimeDocumentResult {
  return { status: "unavailable", ...scope, ...params, reason };
}

function cleanup(current: Binding): unknown {
  let firstError: unknown;
  try {
    current.unsubscribeLifecycle();
  } catch (error) {
    firstError = error;
  }
  for (const remove of current.unregister.splice(0).reverse()) {
    try {
      remove();
    } catch (error) {
      firstError ??= error;
    }
  }
  for (const release of [...current.releases.values()].reverse()) {
    try {
      release();
    } catch (error) {
      firstError ??= error;
    }
  }
  current.releases.clear();
  return firstError;
}

function cleanupFunctions(cleanup: Array<() => void>): unknown {
  let firstError: unknown;
  for (const remove of cleanup.splice(0).reverse()) {
    try {
      remove();
    } catch (error) {
      firstError ??= error;
    }
  }
  return firstError;
}
