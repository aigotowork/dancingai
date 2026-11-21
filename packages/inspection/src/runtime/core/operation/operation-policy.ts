import type { OperationSafety } from "@dancingai/inspection-contracts/values";
import type { OperationPolicyDecision } from "./operation-contracts.js";

export function evaluateOperationPolicy(
  safety: OperationSafety | "unclassified",
  confirmed: boolean,
): OperationPolicyDecision {
  if (safety === "read" || safety === "local-state") {
    return { outcome: "allowed", safety, reason: "allowed-by-default", confirmed };
  }
  if (safety === "network-read" || safety === "mutation") {
    return confirmed
      ? { outcome: "allowed", safety, reason: "confirmed", confirmed: true }
      : { outcome: "denied", safety, reason: "confirmation-required", confirmed: false };
  }
  if (safety === "dangerous") {
    return { outcome: "denied", safety, reason: "dangerous-denied", confirmed };
  }
  return {
    outcome: "denied",
    safety: "unclassified",
    reason: "unclassified-denied",
    confirmed,
  };
}
