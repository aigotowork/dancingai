import type {
  BrowserErrorSource,
  ErrorRecord,
  InteractionRecord,
  InteractionType,
  NetworkCapturePolicy,
  NetworkOutcome,
  NetworkRecord,
  NetworkTransport,
  TimelineRecord,
} from "@dancingai/inspection-contracts/values";
import type { Clock, CollectorLimits, DiagnosticSink, RecordIdFactory } from "./internal.js";
import type { BrowserRealm } from "./realm.js";

/** Lifecycle required of every browser collector implementation. */
export interface ReversibleCollector {
  /** True only while this collector's browser hooks are installed. */
  readonly installed: boolean;

  /** Installs hooks once; repeated calls are no-ops. A failed install rolls back. */
  install(): void;

  /** Removes owned hooks; disposal is terminal and repeated calls are no-ops. */
  dispose(): void;
}

/** Push boundary used by collectors so evidence storage stays outside browser hooks. */
export interface CollectorSink<TRecord> {
  emit(record: TRecord): void;
}

export interface ErrorNormalizationContext {
  readonly source?: BrowserErrorSource;
  readonly timestamp?: number;
  readonly componentId?: string;
}

/** @aiPurpose Select optional finite local network text/JSON capture. @aiUsage Omitted directions remain disabled; byte/time/concurrency values are clamped to finite implementation bounds. */
export type NetworkCaptureOptions = Partial<Omit<NetworkCapturePolicy, "version">>;

export interface BrowserCollectorOptions {
  readonly networkCapture?: NetworkCaptureOptions;
  readonly realm?: BrowserRealm;
  readonly now?: Clock;
  readonly idFactory?: RecordIdFactory;
  readonly limits?: CollectorLimits;
  readonly diagnostics?: DiagnosticSink;
  readonly errorSink?: ErrorSink;
  readonly networkSink?: NetworkSink;
  readonly interactionSink?: InteractionSink;
  readonly timelineSink?: CollectorSink<Readonly<TimelineRecord>>;
}

/** Retained for source compatibility; Runtime Browser no longer owns record queries. */
export interface NetworkFilter {
  readonly transport?: NetworkTransport;
  readonly method?: string;
  readonly outcome?: NetworkOutcome;
  readonly status?: number;
  readonly componentId?: string;
  readonly since?: number;
  readonly limit?: number;
}

/** Retained for source compatibility; Runtime Browser no longer owns record queries. */
export interface InteractionFilter {
  readonly type?: InteractionType;
  readonly componentId?: string;
  readonly since?: number;
  readonly limit?: number;
}

export type ErrorSink = CollectorSink<Readonly<ErrorRecord>>;
export type NetworkSink = CollectorSink<Readonly<NetworkRecord>>;
export type InteractionSink = CollectorSink<Readonly<InteractionRecord>>;
