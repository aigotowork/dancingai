/** @aiPurpose Observe fetch/XHR transparently and append independently bounded body completion facts. */
import type { NetworkBodyResult, NetworkRecord, SerializedValue } from "@dancingai/inspection-contracts/values";
import type { BrowserCollectorOptions, ReversibleCollector } from "../contracts.js";
import {
  bounded,
  cloneAndFreeze,
  DiagnosticReporter,
  defaultIdFactory,
  emitSafely,
  emitTimeline,
  errorMessage,
  normalizeLimits,
  redactText,
  sanitizeMethod,
  sanitizeUrl,
  toSerialized,
} from "../internal.js";
import { CollectorLifecycle } from "../lifecycle.js";
import {
  type BrowserRealm,
  type FetchFunction,
  getDefaultBrowserRealm,
  type XMLHttpRequestLike,
} from "../realm.js";

import { BodySampler } from "./BodySampler.js";
import { fitInlineRecord } from "./inline-record.js";

export interface NetworkRecorderOptions extends BrowserCollectorOptions {}

/** Producer-only capture contract; retention and queries belong to the sink owner. */
export interface NetworkRecorder extends ReversibleCollector {}

interface FetchMetadata {
  readonly id: string;
  readonly method: string;
  readonly url: string;
  readonly startedAt: number;
  readonly requestBody?: ReturnType<BodySampler["request"]>;
}

interface XhrState {
  readonly id: string;
  readonly method: string;
  readonly url: string;
  startedAt: number;
  requestBody?: ReturnType<BodySampler["request"]>;
  readonly xhr: XMLHttpRequestLike;
  outcome?: NetworkRecord["outcome"];
  emitted: boolean;
  removeListeners?: () => void;
}

/** Fetch/XHR metadata with explicit finite local body sampling. */
export class BrowserNetworkRecorder implements NetworkRecorder {
  readonly #bodies: BodySampler;
  readonly #captureConfigured: boolean;
  readonly #realm: BrowserRealm | undefined;
  readonly #sink: NetworkRecorderOptions["networkSink"];
  readonly #timelineSink: NetworkRecorderOptions["timelineSink"];
  readonly #now: () => number;
  readonly #idFactory: (kind: string) => string;
  readonly #limits: ReturnType<typeof normalizeLimits>;
  readonly #diagnostics: DiagnosticReporter;
  readonly #lifecycle: CollectorLifecycle;
  readonly #activeXhrCleanups = new Set<() => void>();

  constructor(options: NetworkRecorderOptions = {}) {
    this.#realm = options.realm ?? getDefaultBrowserRealm();
    this.#sink = options.networkSink;
    this.#timelineSink = options.timelineSink;
    this.#now = options.now ?? Date.now;
    this.#bodies = new BodySampler(options.networkCapture, this.#now);
    this.#captureConfigured = options.networkCapture !== undefined;
    this.#idFactory = options.idFactory ?? defaultIdFactory;
    this.#limits = normalizeLimits(options.limits);
    this.#diagnostics = new DiagnosticReporter(options.diagnostics);
    this.#lifecycle = new CollectorLifecycle(this.#diagnostics);
  }

  get installed(): boolean {
    return this.#lifecycle.installed;
  }

  install(): void {
    if (this.#lifecycle.installed || this.#lifecycle.disposed) return;
    const realm = this.#realm;
    if (realm === undefined)
      throw new Error("A browser realm is required to install network collection");
    this.#lifecycle.install((register) => {
      const global = realm.global;
      if (typeof global.fetch === "function") this.#installFetch(global, register);
      if (global.XMLHttpRequest !== undefined) {
        this.#installXhr(global.XMLHttpRequest.prototype, () => global.location?.href, register);
      }
    });
  }

  dispose(): void {
    this.#lifecycle.dispose();
    this.#bodies.dispose();
    for (const cleanup of [...this.#activeXhrCleanups]) {
      try {
        cleanup();
      } catch (error) {
        this.#diagnostics.report(error, "xhr.in-flight cleanup");
      }
    }
    this.#activeXhrCleanups.clear();
  }

  #installFetch(
    global: { fetch?: FetchFunction; location?: { readonly href: string } },
    register: (cleanup: () => void) => void,
  ): void {
    const original = global.fetch;
    if (typeof original !== "function") return;
    const thisRecorder = this;
    const wrapper: FetchFunction = function (this: unknown, ...args: unknown[]): unknown {
      let metadata: FetchMetadata | undefined;
      try {
        metadata = thisRecorder.#createFetchMetadata(args[0], args[1], global.location?.href);
      } catch (error) {
        thisRecorder.#diagnostics.report(error, "fetch.metadata");
      }
      let result: unknown;
      try {
        result = original.apply(this, args);
      } catch (error) {
        if (metadata !== undefined) {
          try {
            thisRecorder.#emitFetch(metadata, "failed", undefined, error);
          } catch (collectorError) {
            thisRecorder.#diagnostics.report(collectorError, "fetch.failure metadata");
          }
        }
        throw error;
      }
      if (metadata !== undefined) {
        try {
          thisRecorder.#observeFetchPromise(result, metadata);
        } catch (error) {
          thisRecorder.#diagnostics.report(error, "fetch.promise observer");
        }
      }
      return result;
    };
    global.fetch = wrapper;
    register(() => {
      if (global.fetch === wrapper) global.fetch = original;
    });
  }

  #observeFetchPromise(result: unknown, metadata: FetchMetadata): void {
    if (result === null || (typeof result !== "object" && typeof result !== "function")) {
      this.#emitFetch(metadata, "succeeded");
      return;
    }
    let then: unknown;
    try {
      then = (result as { then?: unknown }).then;
    } catch (error) {
      this.#diagnostics.report(error, "fetch.then getter");
      return;
    }
    if (typeof then !== "function") {
      this.#emitFetch(metadata, "succeeded");
      return;
    }
    try {
      (
        then as (
          onFulfilled: (value: unknown) => void,
          onRejected: (reason: unknown) => void,
        ) => unknown
      ).call(
        result,
        (response) => {
          try {
            this.#emitFetch(metadata, responseOutcome(response), response);
          } catch (error) {
            this.#diagnostics.report(error, "fetch.success metadata");
          }
        },
        (reason) => {
          try {
            this.#emitFetch(metadata, isAbort(reason) ? "aborted" : "failed", undefined, reason);
          } catch (error) {
            this.#diagnostics.report(error, "fetch.rejection metadata");
          }
        },
      );
    } catch (error) {
      this.#diagnostics.report(error, "fetch.promise observer");
    }
  }

  #installXhr(
    prototype: XMLHttpRequestLike,
    getBaseUrl: () => string | undefined,
    register: (cleanup: () => void) => void,
  ): void {
    const originalOpen = prototype.open;
    const originalSend = prototype.send;
    const originalAbort = prototype.abort;
    const states = new WeakMap<XMLHttpRequestLike, XhrState>();
    const thisRecorder = this;

    const openWrapper = function (
      this: XMLHttpRequestLike,
      method: string,
      url: string,
      ...args: unknown[]
    ): unknown {
      const result = originalOpen.apply(this, [method, url, ...args]);
      try {
        states.set(this, {
          id: thisRecorder.#idFactory("network"),
          method: sanitizeMethod(method, thisRecorder.#limits.method),
          url: sanitizeUrl(url, thisRecorder.#limits.url, getBaseUrl()),
          startedAt: 0,
          xhr: this,
          emitted: false,
        });
      } catch (error) {
        thisRecorder.#diagnostics.report(error, "xhr.open metadata");
      }
      return result;
    };

    const sendWrapper = function (this: XMLHttpRequestLike, body?: unknown): unknown {
      let state: XhrState | undefined;
      try {
        const current = states.get(this);
        state = current ?? {
          id: thisRecorder.#idFactory("network"),
          method: "GET",
          url: "[unavailable]",
          startedAt: 0,
          xhr: this,
          emitted: false,
        };
        state.startedAt = thisRecorder.#now();
        state.emitted = false;
        if (thisRecorder.#captureConfigured)
          state.requestBody = thisRecorder.#bodies.request(body, state.url, state.method);
        states.set(this, state);
        thisRecorder.#attachXhrListeners(state);
      } catch (error) {
        state?.removeListeners?.();
        state = undefined;
        thisRecorder.#diagnostics.report(error, "xhr.send metadata");
      }
      try {
        return originalSend.apply(this, body === undefined ? [] : [body]);
      } catch (error) {
        if (state !== undefined) {
          try {
            thisRecorder.#emitXhr(state, isAbort(error) ? "aborted" : "failed", error);
          } catch (collectorError) {
            thisRecorder.#diagnostics.report(collectorError, "xhr.send failure metadata");
          }
          state.removeListeners?.();
        }
        throw error;
      }
    };

    const abortWrapper = function (this: XMLHttpRequestLike): unknown {
      const state = states.get(this);
      let result: unknown;
      try {
        result = originalAbort.apply(this);
      } catch (error) {
        if (state !== undefined) {
          try {
            thisRecorder.#emitXhr(state, "aborted", error);
          } catch (collectorError) {
            thisRecorder.#diagnostics.report(collectorError, "xhr.abort failure metadata");
          }
        }
        throw error;
      }
      if (state !== undefined && !state.emitted) {
        try {
          state.outcome = "aborted";
          thisRecorder.#emitXhr(state, "aborted");
        } catch (error) {
          thisRecorder.#diagnostics.report(error, "xhr.abort metadata");
        }
      }
      return result;
    };

    prototype.open = openWrapper;
    register(() => {
      if (prototype.open === openWrapper) prototype.open = originalOpen;
    });
    prototype.send = sendWrapper;
    register(() => {
      if (prototype.send === sendWrapper) prototype.send = originalSend;
    });
    prototype.abort = abortWrapper;
    register(() => {
      if (prototype.abort === abortWrapper) prototype.abort = originalAbort;
    });
  }

  #attachXhrListeners(state: XhrState): void {
    const added: [string, (event: Event) => void][] = [];
    const onLoadEnd = (): void => {
      try {
        this.#emitXhr(state, state.outcome ?? xhrOutcome(state.xhr));
      } catch (error) {
        this.#diagnostics.report(error, "xhr.loadend metadata");
      }
    };
    const onError = (): void => {
      state.outcome = "failed";
    };
    const onAbort = (): void => {
      state.outcome = "aborted";
    };
    const listeners: [string, (event: Event) => void][] = [
      ["loadend", onLoadEnd],
      ["error", onError],
      ["timeout", onError],
      ["abort", onAbort],
    ];
    try {
      for (const [type, listener] of listeners) {
        state.xhr.addEventListener(type, listener);
        added.push([type, listener]);
      }
    } catch (error) {
      for (const [type, listener] of added) {
        try {
          state.xhr.removeEventListener(type, listener);
        } catch {
          // The original XHR path must still run when observation setup is unavailable.
        }
      }
      throw error;
    }
    const removeListeners = (): void => {
      for (const [type, listener] of added) {
        try {
          state.xhr.removeEventListener(type, listener);
        } catch (error) {
          this.#diagnostics.report(error, "xhr.listener cleanup");
        }
      }
      this.#activeXhrCleanups.delete(removeListeners);
    };
    state.removeListeners = removeListeners;
    this.#activeXhrCleanups.add(removeListeners);
  }

  #createFetchMetadata(input: unknown, init: unknown, base: string | undefined): FetchMetadata {
    const request = input as { method?: unknown; url?: unknown } | null;
    const options = init as { method?: unknown; body?: unknown } | null;
    const method = sanitizeMethod(options?.method ?? request?.method, this.#limits.method);
    const url = sanitizeUrl(request?.url ?? input, this.#limits.url, base);
    return {
      id: this.#idFactory("network"),
      method,
      url,
      ...(this.#captureConfigured
        ? {
            requestBody: this.#bodies.request(
              this.#bodies.policy.request ? options?.body : undefined,
              url,
              method,
              this.#bodies.policy.request &&
                options?.body == null &&
                typeof input === "object" &&
                input !== null &&
                "body" in input &&
                (input as Request).body !== null,
            ),
          }
        : {}),
      startedAt: this.#now(),
    };
  }

  #emitFetch(
    metadata: FetchMetadata,
    outcome: NetworkRecord["outcome"],
    response?: unknown,
    error?: unknown,
  ): void {
    if (this.#lifecycle.disposed) return;
    const finishedAt = this.#now();
    const status = responseStatus(response);
    const record = cloneAndFreeze({
      id: metadata.id,
      transport: "fetch" as const,
      method: metadata.method,
      url: metadata.url,
      outcome,
      startedAt: metadata.startedAt,
      finishedAt,
      durationMs: Math.max(0, finishedAt - metadata.startedAt),
      ...(status === undefined ? {} : { status }),
      ...(status === undefined
        ? {}
        : { statusText: bounded(responseStatusText(response), this.#limits.statusText) }),
      ...(error === undefined
        ? {}
        : { errorMessage: errorMessage(error, this.#limits.errorMessage) }),
    });
    this.#publish(record, metadata.requestBody, () =>
      this.#bodies.fetch(response, metadata.url, metadata.method),
    );
  }

  #emitXhr(state: XhrState, outcome: NetworkRecord["outcome"], error?: unknown): void {
    if (state.emitted || this.#lifecycle.disposed) return;
    state.emitted = true;
    state.removeListeners?.();
    const finishedAt = this.#now();
    const status = numberStatus(state.xhr.status);
    const record = cloneAndFreeze({
      id: state.id,
      transport: "xhr" as const,
      method: state.method,
      url: state.url,
      outcome,
      startedAt: state.startedAt,
      finishedAt,
      durationMs: Math.max(0, finishedAt - state.startedAt),
      ...(status === undefined ? {} : { status }),
      ...(typeof state.xhr.statusText === "string"
        ? { statusText: bounded(redactText(state.xhr.statusText), this.#limits.statusText) }
        : {}),
      ...(error === undefined
        ? {}
        : { errorMessage: errorMessage(error, this.#limits.errorMessage) }),
    });
    this.#publish(record, state.requestBody, () =>
      this.#bodies.xhr(state.xhr, state.url, state.method, outcome),
    );
  }

  #publish(
    record: NetworkRecord,
    request: ReturnType<BodySampler["request"]> | undefined,
    sampleResponse: () => ReturnType<BodySampler["fetch"]>,
  ): void {
    if (!this.#captureConfigured || !request) {
      this.#write(record);
      return;
    }
    const response = sampleResponse();
    const capture = {
      policy: this.#bodies.policy,
      requestId: record.id,
      phase: response.done || request.done ? ("summary" as const) : ("complete" as const),
      request: request.current,
      response: response.current,
    };
    this.#write({ ...record, bodyCapture: capture });
    if (response.done || request.done) {
      void Promise.all([request.done ?? request.current, response.done ?? response.current]).then(
        ([requestResult, responseResult]: NetworkBodyResult[]) => {
          if (this.#lifecycle.disposed || !requestResult || !responseResult) return;
          try {
            this.#write({
              ...record,
              id: this.#idFactory("network-body"),
              bodyCapture: {
                ...capture,
                phase: "complete",
                request: requestResult,
                response: responseResult,
              },
            });
          } catch (error) {
            this.#diagnostics.report(error, "network.body completion");
          }
        },
        (error: unknown) => this.#diagnostics.report(error, "network.body observer"),
      );
    }
  }

  #write(value: NetworkRecord): void {
    const record = cloneAndFreeze(fitInlineRecord(value));
    emitSafely(this.#sink, record, this.#diagnostics);
    emitTimeline(
      this.#timelineSink,
      { id: record.id, type: "network", timestamp: record.startedAt },
      // This known record contains bounded strings and data-only policy/results. Bodies
      // deliberately bypass generic preview redaction/depth/string limits.
      record.bodyCapture
        ? (record as unknown as SerializedValue)
        : toSerialized(record, this.#limits),
      this.#diagnostics,
    );
  }
}

export type NetworkRecorderPort = NetworkRecorder;

export function createNetworkRecorder(
  options: NetworkRecorderOptions = {},
): BrowserNetworkRecorder {
  return new BrowserNetworkRecorder(options);
}

function responseOutcome(response: unknown): NetworkRecord["outcome"] {
  const status = responseStatus(response);
  return status !== undefined && status >= 400 ? "failed" : "succeeded";
}

function responseStatus(response: unknown): number | undefined {
  return numberStatus((response as { status?: unknown } | null)?.status);
}

function responseStatusText(response: unknown): string {
  const value = (response as { statusText?: unknown } | null)?.statusText;
  return typeof value === "string" ? redactText(value) : "";
}

function numberStatus(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : undefined;
}

function xhrOutcome(xhr: XMLHttpRequestLike): NetworkRecord["outcome"] {
  const status = numberStatus(xhr.status);
  return status !== undefined && status >= 400 ? "failed" : "succeeded";
}

function isAbort(error: unknown): boolean {
  return (error as { name?: unknown } | null)?.name === "AbortError";
}
