import type { BrowserErrorSource, ErrorRecord } from "@dancingai/inspection-contracts/values";
import type {
  BrowserCollectorOptions,
  ErrorNormalizationContext,
  ReversibleCollector,
} from "../contracts.js";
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
  safeComponentId,
  sanitizeUrl,
  toSerialized,
} from "../internal.js";
import { CollectorLifecycle } from "../lifecycle.js";
import { type BrowserRealm, getDefaultBrowserRealm } from "../realm.js";

export interface ErrorCollectorOptions extends BrowserCollectorOptions {}

export interface ErrorCollector extends ReversibleCollector {
  normalizeError(error: unknown, context?: ErrorNormalizationContext): Readonly<ErrorRecord>;
}

/** Reversible window/Promise/console error collector with no browser-object output. */
export class BrowserErrorCollector implements ErrorCollector {
  readonly #realm: BrowserRealm | undefined;
  readonly #sink: ErrorCollectorOptions["errorSink"];
  readonly #timelineSink: ErrorCollectorOptions["timelineSink"];
  readonly #now: () => number;
  readonly #idFactory: (kind: string) => string;
  readonly #limits: ReturnType<typeof normalizeLimits>;
  readonly #diagnostics: DiagnosticReporter;
  readonly #lifecycle: CollectorLifecycle;

  constructor(options: ErrorCollectorOptions = {}) {
    this.#realm = options.realm ?? getDefaultBrowserRealm();
    this.#sink = options.errorSink;
    this.#timelineSink = options.timelineSink;
    this.#now = options.now ?? Date.now;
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
      throw new Error("A browser realm is required to install error collection");
    this.#lifecycle.install((register) => {
      const global = realm.global;
      const onError = (event: Event): void => {
        try {
          const errorEvent = event as ErrorEvent;
          this.#emit(
            errorEvent.error ?? errorEvent.message,
            { source: "window-error", timestamp: this.#now() },
            {
              filename: sanitizeUrl(
                errorEvent.filename,
                this.#limits.url,
                realm.global.location?.href,
              ),
              line: numberOrUndefined(errorEvent.lineno),
              column: numberOrUndefined(errorEvent.colno),
            },
          );
        } catch (error) {
          this.#diagnostics.report(error, "window.error collector");
        }
      };
      const onUnhandledRejection = (event: Event): void => {
        try {
          const rejection = event as PromiseRejectionEvent;
          this.#emit(rejection.reason, { source: "unhandled-rejection", timestamp: this.#now() });
        } catch (error) {
          this.#diagnostics.report(error, "window.unhandledrejection collector");
        }
      };
      global.addEventListener("error", onError);
      register(() => global.removeEventListener("error", onError));
      global.addEventListener("unhandledrejection", onUnhandledRejection);
      register(() => global.removeEventListener("unhandledrejection", onUnhandledRejection));

      const consoleObject = global.console;
      if (consoleObject !== undefined && typeof consoleObject.error === "function") {
        const original = consoleObject.error;
        const wrapper = function (this: unknown, ...args: unknown[]): unknown {
          let result: unknown;
          let thrown: unknown;
          let didThrow = false;
          try {
            result = original.apply(this, args);
          } catch (error) {
            thrown = error;
            didThrow = true;
          } finally {
            try {
              thisCollector.#emit(
                args[0],
                { source: "console-error", timestamp: thisCollector.#now() },
                args.length > 1 ? { arguments: args } : undefined,
              );
            } catch (error) {
              thisCollector.#diagnostics.report(error, "console.error collector");
            }
          }
          if (didThrow) throw thrown;
          return result;
        };
        const thisCollector = this;
        consoleObject.error = wrapper;
        register(() => {
          if (consoleObject.error === wrapper) consoleObject.error = original;
        });
      }
    });
  }

  dispose(): void {
    this.#lifecycle.dispose();
  }

  normalizeError(error: unknown, context: ErrorNormalizationContext = {}): Readonly<ErrorRecord> {
    const source: BrowserErrorSource = context.source ?? "console-error";
    const timestamp = finiteTimestamp(context.timestamp, this.#now());
    const candidate = error as { name?: unknown; message?: unknown; stack?: unknown } | null;
    const name =
      typeof candidate?.name === "string"
        ? bounded(redactText(candidate.name), this.#limits.name)
        : undefined;
    const message = errorMessage(error, this.#limits.message);
    const stack =
      typeof candidate?.stack === "string"
        ? bounded(redactText(candidate.stack), this.#limits.stack)
        : undefined;
    const details =
      error !== null && typeof error === "object" && !(error instanceof Error)
        ? toSerialized(error, this.#limits)
        : undefined;
    const componentId = safeComponentId(context.componentId);
    return cloneAndFreeze({
      id: this.#idFactory("error"),
      source,
      message,
      timestamp,
      ...(name === undefined ? {} : { name }),
      ...(stack === undefined ? {} : { stack }),
      ...(componentId === undefined ? {} : { componentId }),
      ...(details === undefined ? {} : { details }),
    });
  }

  #emit(error: unknown, context: ErrorNormalizationContext, details?: unknown): void {
    const normalized = this.normalizeError(error, context);
    const withDetails =
      details === undefined
        ? normalized
        : cloneAndFreeze({ ...normalized, details: toSerialized(details, this.#limits) });
    emitSafely(this.#sink, withDetails, this.#diagnostics);
    emitTimeline(
      this.#timelineSink,
      {
        id: withDetails.id,
        type: "error",
        ...(withDetails.componentId === undefined ? {} : { componentId: withDetails.componentId }),
        timestamp: withDetails.timestamp,
      },
      toSerialized(withDetails, this.#limits),
      this.#diagnostics,
    );
  }
}

export type ErrorCollectorPort = ErrorCollector;

export function createErrorCollector(options: ErrorCollectorOptions = {}): BrowserErrorCollector {
  return new BrowserErrorCollector(options);
}

function numberOrUndefined(value: number | undefined): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined;
}

function finiteTimestamp(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}
