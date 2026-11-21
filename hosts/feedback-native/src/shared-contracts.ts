/** @aiPurpose Defines Browser-safe original target identity and explicit native transport policy. */

import type {ActorRef, ProjectId} from "@dancingai/feedback/history-model";
import type { BridgeLimits } from "@dancingai/feedback/clients/bridge";


/** @aiPurpose Fixes the complete original provider and caller identity. @aiUsage Compare every field before provider acquisition and recovery; profile names never replace this value. */
export type BrowserProjectTarget = {readonly projectId: ProjectId; readonly actor: ActorRef} & { readonly backend: "sqlite" | "filesystem"; readonly dataDir: string };

/** @aiPurpose Presents only deployment-configured existing projects. @aiUsage Trusted extension UI may select one profile; a page cannot supply configuration. */
export type BrowserProjectProfile = { readonly id: string; readonly label: string; readonly target: BrowserProjectTarget };

/** @aiPurpose Bounds both directions of lossless native fragmentation. @aiUsage Use positive safe integers; encoded, partial, queued and deadline budgets are enforced before dispatch. */
export type BrowserTransportLimits = {
  readonly maxPacketBytes: number;
  readonly fragmentBytes: number;
  readonly maxEncodedFrameBytes: number;
  readonly maxQueuedBytes: number;
  readonly maxQueuedFrames: number;
  readonly partialTimeoutMs: number;
};

/** @aiPurpose Describes the narrow Chrome-owned event subscription surface. @aiUsage Product installs and removes its own listeners only. */
export type NativeEvent<T extends (...args: never[]) => void> = { addListener(listener: T): void; removeListener(listener: T): void };

/** @aiPurpose Represents one already established Chrome native port. @aiUsage This channel belongs to the returned session and must not be shared across targets. */
export type BrowserNativePort = {
  postMessage(message: unknown): void;
  disconnect(): void;
  readonly onMessage: NativeEvent<(message: unknown) => void>;
  readonly onDisconnect: NativeEvent<() => void>;
};

/** @aiPurpose Injects the actual extension runtime without importing platform SDKs. @aiUsage Supply Chrome runtime from an extension page or worker; no page-level Client proxy is provided. */
export type BrowserNativeRuntime = { readonly id: string; connectNative(name: string): BrowserNativePort };

/** @aiPurpose Fixes trusted extension identity, host name and finite transport policy. @aiUsage These are deployment options, never page input; native policy must match before opening a provider. */
export type BrowserHostOptions = {
  readonly runtime: BrowserNativeRuntime;
  readonly extensionId: string;
  readonly nativeHostName: string;
  readonly limits: BridgeLimits;
  readonly transport: BrowserTransportLimits;
};
