import type { IncomingMessage } from "node:http";
import type { ClientRuntimeBinding } from "@dancingai/inspection/client";
import type { TrustedClientBrokerOptions, TrustedClientBinding } from "./client-broker.js";

/** Independently configured durable authority; never derived from a browser request. */
export type TrustedDevelopmentBinding = ClientRuntimeBinding & {
  readonly profile: "durable-v1";
  readonly origin: string;
  readonly reviewSessionId: string;
};

/** Node-only embedding ports. See docs/trusted-development-host.md before implementing. */
export interface TrustedDevelopmentHostOptions {
  /** Optional expected mount; otherwise derived from the trusted Runtime role URL. */
  readonly basePath?: string;
  /** Explicit private-network HTTP development; exact origin/role admission still applies. */
  readonly allowLanHttp?: boolean;
  readonly binding: TrustedDevelopmentBinding;
  /** Root-relative Vite application module; serve adds it to dependency scanning before gated evaluation. */
  readonly applicationEntry?: string;
  /** Public Server origin selects explicit browser-entered persistent token access. */
  readonly tokenStorageOrigin?: string;
  /** Independent page Client authority and exact endpoint, supplied only by the Node host. */
  readonly pageClient?: TrustedClientBrokerOptions & {
    readonly url: string;
    /** Optional unified Server reader origin; locator only, never a grant. */
    readonly issueReaderOrigin?: string;
  };
  readonly deadlineMs?: number;
  readonly maxConcurrent?: number;
  /** Node broker issuance freshness tolerance, 0–1000ms; does not extend ticket expiry. */
  readonly maxClockSkewMs?: number;
  authorizeDocument(request: TrustedDevelopmentDocumentRequest): boolean | Promise<boolean>;
  issueTicket(request: TrustedDevelopmentTicketRequest): Promise<unknown>;
}

export interface TrustedDevelopmentTicketRequest {
  readonly binding: TrustedDevelopmentBinding;
  readonly signal: AbortSignal;
}

export interface TrustedDevelopmentDocumentRequest extends TrustedDevelopmentTicketRequest {
  readonly request: IncomingMessage;
  /** Per-generation selector. The embedding must independently enroll/approve it. */
  readonly documentId: string;
}

export interface ResolvedTrustedDevelopmentHost extends TrustedDevelopmentHostOptions {
  /** Always recovered from the validated Runtime role endpoint, including the root default. */
  readonly basePath: string;
  readonly deadlineMs: number;
  readonly maxConcurrent: number;
}

/** The only host projection allowed into browser source. */
export interface TrustedDevelopmentBrowserOptions {
  readonly basePath?: string;
  readonly allowLanHttp?: boolean;
  readonly binding: TrustedDevelopmentBinding;
  readonly applicationEntry?: string;
  /** Public Server origin selects explicit browser-entered persistent token access. */
  readonly tokenStorageOrigin?: string;
  readonly pageClient?: { readonly binding: TrustedClientBinding; readonly url: string; readonly issueReaderOrigin?: string };
  readonly deadlineMs: number;
}
