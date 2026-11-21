import type { IncomingMessage } from "node:http";
import { AUTHENTICATION_CLOCK_SKEW_MS, isSaasBinding, isPrivateNetworkOrigin, type SaasBinding } from "@dancingai/inspection-contracts/protocol";
import { createBoundedTicketBroker, type TrustedDevelopmentBroker } from "./broker.js";
import type { ServerTicketIssuer } from "./server-ticket-issuer.js";

export type TrustedClientBinding = Readonly<
  Extract<SaasBinding, { role: "client" }> & { origin: string }
>;
export interface TrustedClientDocumentRequest {
  readonly request: IncomingMessage;
  readonly documentId: string;
  readonly binding: TrustedClientBinding;
  readonly signal: AbortSignal;
}
export interface TrustedClientBrokerOptions {
  readonly binding: TrustedClientBinding;
  readonly allowLanHttp?: boolean;
  readonly deadlineMs?: number;
  readonly maxConcurrent?: number;
  readonly maxClockSkewMs?: number;
  authorizeDocument(request: TrustedClientDocumentRequest): boolean | Promise<boolean>;
  issueTicket: ServerTicketIssuer;
}
/** Independent client authority; same-origin browser delivery never inherits runtime approval. */
export function createTrustedClientBroker(
  options: TrustedClientBrokerOptions,
): TrustedDevelopmentBroker {
  const fail = () => new TypeError("DancingAI client broker configuration invalid");
  if (
    !options ||
    !isSaasBinding(options.binding) ||
    options.binding.role !== "client" ||
    typeof options.binding.origin !== "string" ||
    typeof options.authorizeDocument !== "function" ||
    typeof options.issueTicket !== "function"
  )
    throw fail();
  const origin = new URL(options.binding.origin);
  const deadlineMs = options.deadlineMs ?? 10_000;
  const maxConcurrent = options.maxConcurrent ?? 8;
  const maxClockSkewMs = options.maxClockSkewMs ?? 0;
  if (
    (origin.protocol !== "https:" &&
      !(
        origin.protocol === "http:" && (["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname) || options.allowLanHttp === true && isPrivateNetworkOrigin(origin.origin))
      )) ||
    !Number.isInteger(deadlineMs) ||
    deadlineMs < 50 ||
    deadlineMs > 15_000 ||
    !Number.isInteger(maxConcurrent) ||
    maxConcurrent < 1 ||
    maxConcurrent > 32 ||
    !Number.isInteger(maxClockSkewMs) || maxClockSkewMs < 0 || maxClockSkewMs > AUTHENTICATION_CLOCK_SKEW_MS
  )
    throw fail();
  return createBoundedTicketBroker(
    {
      binding: Object.freeze({ ...options.binding }),
      allowLanHttp: options.allowLanHttp === true,
      deadlineMs,
      maxConcurrent,
      maxClockSkewMs,
      authorizeDocument: options.authorizeDocument.bind(options),
      issueTicket: options.issueTicket.bind(options),
    },
    "/__dancingai/client-ticket",
  );
}
