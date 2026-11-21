/** @aiPurpose Exposes the concrete project-free CLI source factory and its host selection. @aiUsage Product composition reads profile before initialization and reuses the same instance in runSourceCli. */
export { createCliSource } from "./source.js";
/** @aiPurpose Exposes CLI-owned host input contracts without redefining shared Source facts. @aiUsage Import SourceAdapter/CaptureFacts from the shared Sources entry. */
export type { CliHostOptions, CliSelection } from "./source.js";
/** @aiPurpose Exposes preview/inspect and explicit prepare/apply/resume without owning the executable. @aiUsage Inject IO and the required application context; consume the returned exitCode instead of exiting here. */
export { runSourceCli } from "./runner.js";
/** @aiPurpose Makes structured local preview reports available to Product routing. @aiUsage A successful preview never proves a write or authorizes replacing an original recovery plan. */
export type { SourceCliContext, SourceCliReport, CliCommandReport, CliPreviewItem, CliApplicationChecks, CliExternalFacts } from "./runner.js";
/** @aiPurpose Publishes the narrow delivery facade, verifier and report contracts. @aiUsage Product binds its own receipt verifier to the same Client project/actor scope. */
export type { CliImportClient, CaptureReceiptVerifier, CliImportReport } from "./import-control.js";
/** @aiPurpose Publishes the native format and import mapping version implemented by this runner. @aiUsage Product accepts this mapping explicitly before applying imports. */
export { NATIVE_SCHEMA_VERSION, CLI_MAPPING_VERSION } from "./native-input.js";
/** @aiPurpose Publishes offline integrity inspection for fixed Packet read-view bundles. @aiUsage Inspection requires only an absolute directory and optional local bounds/cancellation, with no Client or SourceAdapter. */
export { inspectPacketBundle, PACKET_BUNDLE_SCHEMA, PACKET_BUNDLE_LIMITS } from './packet-bundle.js';
/** @aiPurpose Publishes the checked portable-envelope and inspection contracts. @aiUsage Consume facts only from integrity-verified complete or partial reports. */
export type { InspectPacketBundleRequest, PacketInspectionReport, PacketInspectionResult, PacketBundleManifest, PacketBundleFile, PacketBundleEvidence } from './packet-bundle.js';
/** @aiPurpose Publishes create-only export of an existing fixed Packet. @aiUsage Product borrows its scoped Client, forwards cancellation and retains process IO/provider closure ownership. */
export { exportPacketBundle } from './packet-export.js';
/** @aiPurpose Publishes exact export request, borrowed-read Client and publication report contracts. @aiUsage Keep publication-unconfirmed distinct from pre-publication failure and valid partial output. */
export type { ExportPacketBundleRequest, PacketExportClient, PacketExportReport, PacketExportResult } from './packet-export.js';
