export {canvasScenes, subscribeCanvasScenes} from '../canvas/index.js';
export type {CanvasScene, CanvasDetail} from '../canvas/index.js';
export type {
  BrowserErrorSource,
  ErrorRecord,
  InteractionRecord,
  InteractionTargetSummary,
  InteractionType,
  NetworkOutcome,
  NetworkRecord,
  NetworkTransport,
} from "@dancingai/inspection-contracts/values";
export type { BrowserCollectorsOptions } from "./BrowserCollectors.js";
export {
  BrowserCollectors,
  createBrowserCollectors,
  createBrowserEvidenceCollectors,
} from "./BrowserCollectors.js";
export type {
  BrowserCollectorOptions,
  NetworkCaptureOptions,
  CollectorSink,
  ErrorNormalizationContext,
  ErrorSink,
  InteractionFilter,
  InteractionSink,
  NetworkFilter,
  NetworkSink,
  ReversibleCollector,
} from "./contracts.js";
export type {
  ErrorCollector,
  ErrorCollectorOptions,
  ErrorCollectorPort,
} from "./error/ErrorCollector.js";
export { BrowserErrorCollector, createErrorCollector } from "./error/ErrorCollector.js";
export type {
  ComponentInteractionResolver,
  InteractionRecorder,
  InteractionRecorderOptions,
  InteractionRecorderPort,
} from "./interaction/InteractionRecorder.js";
export {
  BrowserInteractionRecorder,
  createInteractionRecorder,
} from "./interaction/InteractionRecorder.js";
export type {
  Clock,
  CollectorLimits,
  DiagnosticSink,
  RecordIdFactory,
} from "./internal.js";
export type {
  NavigationCollectorOptions,
  NavigationRecord,
  NavigationSink,
} from "./navigation/NavigationCollector.js";
export {
  BrowserNavigationCollector,
  createNavigationCollector,
} from "./navigation/NavigationCollector.js";
export type {
  NetworkRecorder,
  NetworkRecorderOptions,
  NetworkRecorderPort,
} from "./network/NetworkRecorder.js";
export { BrowserNetworkRecorder, createNetworkRecorder } from "./network/NetworkRecorder.js";
export type {
  BrowserAuditInvocation,
  BrowserAuditRequest,
  BrowserAuditRunner,
} from "./RequestAuditAdapter.js";
export {
  BrowserAuditAdapter,
  BrowserRequestAuditAdapter,
  createBrowserAuditAdapter,
} from "./RequestAuditAdapter.js";
export type {
  BrowserConsole,
  BrowserEventTarget,
  BrowserGlobal,
  BrowserHistory,
  BrowserListener,
  BrowserRealm,
  ComponentAttribution,
  ComponentAttributionResolver,
  FetchFunction,
  XMLHttpRequestConstructor,
  XMLHttpRequestLike,
} from "./realm.js";
export { createBrowserRealm } from "./realm.js";
export type { TimelineSink } from "./timeline/TimelineSink.js";
