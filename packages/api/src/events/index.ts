/** @aiPurpose Expose deterministic event delivery transitions without storage or producer dependencies. */

export type {
  DeliveryClaim,
  DeliveryPolicy,
  DeliveryState,
  DeliveryTransition,
} from "./delivery.js";
export { claimDelivery, isDeliveryDue, settleDelivery } from "./delivery.js";
