import type { BrowserCollectorOptions, CollectorSink, ReversibleCollector } from "../contracts.js";
import {
  bounded,
  cloneAndFreeze,
  DiagnosticReporter,
  defaultIdFactory,
  emitSafely,
  emitTimeline,
  normalizeLimits,
  sanitizeUrl,
  toSerialized,
} from "../internal.js";
import { CollectorLifecycle } from "../lifecycle.js";
import { type BrowserRealm, getDefaultBrowserRealm } from "../realm.js";

export interface NavigationRecord {
  readonly id: string;
  readonly kind: "push-state" | "replace-state" | "pop-state" | "hash-change";
  readonly timestamp: number;
  readonly url: string;
  readonly previousUrl?: string;
}

export type NavigationSink = CollectorSink<Readonly<NavigationRecord>>;

export interface NavigationCollectorOptions extends BrowserCollectorOptions {
  readonly navigationSink?: NavigationSink;
}

/** Captures URL transitions without retaining history state or changing navigation. */
export class BrowserNavigationCollector implements ReversibleCollector {
  readonly #realm: BrowserRealm | undefined;
  readonly #sink: NavigationSink | undefined;
  readonly #timelineSink: NavigationCollectorOptions["timelineSink"];
  readonly #now: () => number;
  readonly #idFactory: (kind: string) => string;
  readonly #limits: ReturnType<typeof normalizeLimits>;
  readonly #diagnostics: DiagnosticReporter;
  readonly #lifecycle: CollectorLifecycle;
  #lastUrl: string | undefined;

  constructor(options: NavigationCollectorOptions = {}) {
    this.#realm = options.realm ?? getDefaultBrowserRealm();
    this.#sink = options.navigationSink;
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
      throw new Error("A browser realm is required to install navigation collection");
    this.#lifecycle.install((register) => {
      const global = realm.global;
      this.#lastUrl = typeof global.location?.href === "string" ? global.location.href : undefined;
      const onPopState = (): void => this.#capture("pop-state");
      const onHashChange = (): void => this.#capture("hash-change");
      global.addEventListener("popstate", onPopState);
      register(() => global.removeEventListener("popstate", onPopState));
      global.addEventListener("hashchange", onHashChange);
      register(() => global.removeEventListener("hashchange", onHashChange));

      const history = global.history;
      if (history === undefined) return;
      const originalPush = history.pushState;
      const originalReplace = history.replaceState;
      const thisCollector = this;
      const pushWrapper = function (this: unknown, ...args: unknown[]): unknown {
        const result = originalPush.apply(this, args);
        thisCollector.#capture("push-state", args[2]);
        return result;
      };
      const replaceWrapper = function (this: unknown, ...args: unknown[]): unknown {
        const result = originalReplace.apply(this, args);
        thisCollector.#capture("replace-state", args[2]);
        return result;
      };
      history.pushState = pushWrapper;
      register(() => {
        if (history.pushState === pushWrapper) history.pushState = originalPush;
      });
      history.replaceState = replaceWrapper;
      register(() => {
        if (history.replaceState === replaceWrapper) history.replaceState = originalReplace;
      });
    });
  }

  dispose(): void {
    this.#lifecycle.dispose();
  }

  #capture(kind: NavigationRecord["kind"], requestedUrl?: unknown): void {
    try {
      this.#emit(kind, requestedUrl);
    } catch (error) {
      this.#diagnostics.report(error, `navigation.${kind}`);
    }
  }

  #emit(kind: NavigationRecord["kind"], requestedUrl?: unknown): void {
    if (this.#lifecycle.disposed) return;
    const global = this.#realm?.global;
    const current =
      requestedUrl ??
      (typeof global?.location?.href === "string" ? global.location.href : undefined);
    const url = sanitizeUrl(current, this.#limits.url, this.#lastUrl);
    const previousUrl =
      this.#lastUrl === undefined ? undefined : sanitizeUrl(this.#lastUrl, this.#limits.url);
    this.#lastUrl = url;
    const record = cloneAndFreeze({
      id: this.#idFactory("navigation"),
      kind,
      timestamp: this.#now(),
      url,
      ...(previousUrl === undefined ? {} : { previousUrl: bounded(previousUrl, this.#limits.url) }),
    });
    emitSafely(this.#sink, record, this.#diagnostics);
    emitTimeline(
      this.#timelineSink,
      { id: record.id, type: "interaction", timestamp: record.timestamp },
      toSerialized(
        { kind: record.kind, url: record.url, previousUrl: record.previousUrl },
        this.#limits,
      ),
      this.#diagnostics,
    );
  }
}

export function createNavigationCollector(
  options: NavigationCollectorOptions = {},
): BrowserNavigationCollector {
  return new BrowserNavigationCollector(options);
}
