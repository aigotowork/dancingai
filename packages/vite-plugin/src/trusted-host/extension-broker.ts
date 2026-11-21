import type { IncomingMessage } from "node:http";
import { isChromeExtensionOrigin, isSaasBinding, type SaasBinding } from "@dancingai/inspection-contracts/protocol";
import { createBoundedTicketBroker, type TrustedDevelopmentBroker } from "./broker.js";
import type { ServerTicketIssuer } from "./server-ticket-issuer.js";

export interface TrustedExtensionInstanceRequest {
  readonly request: IncomingMessage;
  readonly instanceId: string;
  readonly binding: Readonly<Extract<SaasBinding, { role: "client" }> & { origin: string }>;
  readonly signal: AbortSignal;
}
export interface TrustedExtensionBrokerOptions {
  readonly brokerOrigin: string;
  readonly binding: TrustedExtensionInstanceRequest["binding"];
  readonly deadlineMs?: number;
  readonly maxConcurrent?: number;
  authorizeInstance(request: TrustedExtensionInstanceRequest): boolean | Promise<boolean>;
  issueTicket: ServerTicketIssuer;
}
/** Explicit Extension policy; no cookie session or runtime/Console grant participates. */
export function createTrustedExtensionBroker(
  options: TrustedExtensionBrokerOptions,
): TrustedDevelopmentBroker {
  const fail = () => new TypeError("DancingAI Extension broker configuration invalid");
  if (
    !options ||
    !isSaasBinding(options.binding) ||
    options.binding.role !== "client" ||
    !isChromeExtensionOrigin(options.binding.origin) ||
    typeof options.authorizeInstance !== "function" ||
    typeof options.issueTicket !== "function"
  )
    throw fail();
  let broker: URL;
  try {
    broker = new URL(options.brokerOrigin);
  } catch {
    throw fail();
  }
  const deadlineMs = options.deadlineMs ?? 10_000;
  const maxConcurrent = options.maxConcurrent ?? 8;
  if (
    broker.origin !== options.brokerOrigin ||
    (broker.protocol !== "https:" &&
      !(
        broker.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(broker.hostname)
      )) ||
    !Number.isInteger(deadlineMs) ||
    deadlineMs < 50 ||
    deadlineMs > 15_000 ||
    !Number.isInteger(maxConcurrent) ||
    maxConcurrent < 1 ||
    maxConcurrent > 32
  )
    throw fail();
  const authorize = options.authorizeInstance.bind(options);
  return createBoundedTicketBroker(
    {
      binding: Object.freeze({ ...options.binding }),
      deadlineMs,
      maxConcurrent,
      authorizeDocument: ({ request, documentId, binding, signal }) =>
        authorize({ request, instanceId: documentId, binding, signal }),
      issueTicket: options.issueTicket.bind(options),
    },
    "/__dancingai/extension-ticket",
    { brokerOrigin: broker.origin },
  );
}
