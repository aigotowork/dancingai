/** Public configuration for the Page-owned optional HTTP feedback connection. */
import type { ServiceLocationResult, ServiceRequestOptions } from "@dancingai/api/service";
import type { FeedbackServiceDiscovery, FeedbackClient } from "@dancingai/api/feedback";
import type { ContextComposer, ContextComposerOptions, PromptContent, CompositionSubmitResult } from "../../feedback-ui/context-composer/index.js";

export type InspectionServiceState = ServiceLocationResult | { state: "locating" | "connecting" | "disconnected" } | { state: "connected"; discovery: FeedbackServiceDiscovery };

/** Location is not a grant. Credentials stay in memory; Runtime authority is independent. */
export interface InspectionFeedbackServiceOptions extends Pick<ServiceRequestOptions, "fetch" | "headers" | "credentials"> {
  /** Omit for bounded same-origin metadata → locator → default-path location. */
  readonly endpoint?: string;
  /** Project token supplied at runtime, never a build setting or saved preference. */
  readonly token?: string;
  /** Trusted host opt-in for its fixed same-origin project only. Undefined means the host is checking; null means signed out. */
  readonly accountSession?: {
    getSnapshot(): string | null | undefined;
    subscribe(listener: () => void): () => void;
  };
  /** Optional management destination; otherwise use the selected service’s canonical UI. */
  readonly managementUrl?: string;
  /** Destination when the service offers several spaces. Omit to use its sole writable space. */
  readonly spaceId?: string;
  /** One connection attempt after unambiguous discovery, including refresh; defaults to true. Never submits. */
  readonly autoConnect?: boolean;
  readonly expectedActorId?: string;
  /** Receives detached location/admission facts, never credentials or a Client. */
  readonly onStateChange?: (state: InspectionServiceState) => void;
}

/** Internal composition port; the original local workspace retains the only editor. */
export interface LocalFeedbackServiceHost {
  readonly document: Document;
  readonly signal: AbortSignal;
  /** An ephemeral host may explicitly own in-memory originals across reconnects. */
  readonly submissionMemory?: import('../controller.js').ServiceAttemptMemory;
  editor(): Promise<ContextComposer | null>;
  guardSwitch(allowed: () => boolean): () => void;
  /** Surface unresolved original effects in the host's normal disclosure; no authority transfer. */
  attention?(message: string): void;
  changed?(): void;
  managementUrl?(url: string | undefined): void;
}

/** Credentials and clients never enter this editable connection projection. */
export interface FeedbackConnectionState {
 readonly status: InspectionServiceState['state']; readonly endpoint: string; readonly spaceId: string;
 readonly spaces: readonly {id:string;name:string}[]; readonly busy:boolean; readonly locked:boolean; readonly message:string;
 readonly project?: boolean; readonly sessionExpires?: number; readonly rememberEndpoint?: string;
 readonly projectAccess?: 'missing-token' | 'invalid-token' | 'forbidden' | 'insufficient-access';
}
export const projectAccessMessages = {
  'missing-token': '请输入项目令牌。',
  'invalid-token': '令牌未获接受。请确认它属于当前项目，或使用轮换后的令牌。',
  'forbidden': '项目拒绝此页面访问。请核对允许的网页来源和令牌权限。',
  'insufficient-access': '当前令牌没有完整的项目权限，请换用项目令牌。',
} satisfies Record<NonNullable<FeedbackConnectionState['projectAccess']>, string>;
export interface LocalFeedbackServiceMount {
  referenceScope(): (() => boolean) | undefined;
  retain: NonNullable<ContextComposerOptions['retain']>;
  savedFeedbackUrl(result: Extract<CompositionSubmitResult, {state: 'saved'}>): string | undefined;
  /** Revalidate the fixed account connection after Workbench SPA navigation. */
  refreshAccountAfterNavigation(): boolean;
}
export interface LocalFeedbackServiceMount {configuration():FeedbackConnectionState; selectSpace(id:string):Promise<void>; publishMaterials: NonNullable<ContextComposerOptions['publishMaterials']>; history(): NonNullable<NonNullable<ContextComposerOptions['submission']>['history']> | undefined; /** Detached projection from the existing original journal, including reload recovery. */ park(): Promise<boolean>; parked(): import('../../feedback-ui/context-composer/contracts.js').ParkedFeedbackHistory | undefined; original(): NonNullable<ContextComposerOptions['submission']>['original']; client?(): FeedbackClient | undefined; isConnected(): boolean; submit(content: PromptContent): Promise<CompositionSubmitResult>; submitMany(contents: PromptContent[]): Promise<CompositionSubmitResult>; recover(content: PromptContent): Promise<CompositionSubmitResult>; refresh(endpoint?: string, token?: string, remember?: boolean): Promise<void>; check(endpoint: string, token?: string): Promise<string>; forgetSession(): Promise<void>; state(): InspectionServiceState; disconnect(): void; dispose(): void; }
