import { createHmac } from "node:crypto";
import {
  createExternalActivitySigningInput,
  EXTERNAL_ACTIVITY_HEADERS,
  type ExternalActivityEvent,
  serializeExternalActivityEvent,
} from "@dancingai/inspection-contracts/protocol";
import type { EventPublisher } from "../application/operations-contracts.js";
import { ServerServiceError } from "../domain/service-failure.js";
import { sendWebhook, type WebhookNetworkOptions, webhookUrl } from "./webhook-network.js";

export interface WebhookPublisherOptions extends WebhookNetworkOptions {
  /** Deployment secrets; only key IDs are persisted in destination metadata. */
  signingKeys: Readonly<Record<string, string>>;
  now?: () => number;
}
/** Signs Protocol's exact minimized body and makes one bounded HTTPS attempt. */
export function createWebhookPublisher(options: WebhookPublisherOptions): EventPublisher {
  const keys = { ...options.signingKeys };
  for (const [id, secret] of Object.entries(keys))
    if (
      !/^[A-Za-z0-9_-]{1,64}$/.test(id) ||
      typeof secret !== "string" ||
      secret.length < 32 ||
      secret.length > 4096
    )
      throw new ServerServiceError("invalid-input", "Invalid webhook signing configuration");
  const validateDestination = (url: string, keyId: string) => {
    webhookUrl(url);
    if (!Object.hasOwn(keys, keyId))
      throw new ServerServiceError("invalid-input", "Unknown signing key ID");
  };
  return {
    validateDestination,
    async publish(destination, delivery, activity, signal) {
      validateDestination(destination.url, destination.keyId);
      const event: ExternalActivityEvent = {
        version: 1,
        deliveryId: delivery.id,
        eventId: activity.id,
        projectId: activity.projectId,
        type: activity.type,
        committedAt: activity.createdAt,
        ...(activity.reviewSessionId ? { reviewSessionId: activity.reviewSessionId } : {}),
      };
      const timestamp = (options.now ?? Date.now)();
      const body = serializeExternalActivityEvent(event);
      const signature = createHmac("sha256", keys[destination.keyId] as string)
        .update(createExternalActivitySigningInput(event, timestamp))
        .digest("hex");
      await sendWebhook(
        webhookUrl(destination.url),
        Buffer.from(body),
        {
          [EXTERNAL_ACTIVITY_HEADERS.timestamp]: String(timestamp),
          [EXTERNAL_ACTIVITY_HEADERS.keyId]: destination.keyId,
          [EXTERNAL_ACTIVITY_HEADERS.signature]: `v1=${signature}`,
        },
        signal,
        options,
      );
    },
  };
}
