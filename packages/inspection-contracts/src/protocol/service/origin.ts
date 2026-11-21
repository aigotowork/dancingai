/** Canonical non-null origin grammar; native null eligibility and allowlist authority stay with Server. */
import { isCanonicalBoundedString } from "../internal/validation.js";
import { SAAS_LIMITS } from "./model.js";

export function isChromeExtensionOrigin(value: unknown): value is string {
  return typeof value === "string" && /^chrome-extension:\/\/[a-p]{32}$/.test(value);
}
export function isSaasOrigin(value: unknown, role: unknown): value is string {
  if (role !== "client" && role !== "runtime") return false;
  if (role === "client" && isChromeExtensionOrigin(value)) return true;
  if (!isCanonicalBoundedString(value, SAAS_LIMITS.origin)) return false;
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && url.origin === value;
  } catch {
    return false;
  }
}

/** @aiPurpose Recognize exact loopback/RFC1918 HTTP(S) origins. @aiUsage This address predicate grants no access; development hosts must explicitly opt into LAN admission. */
export function isPrivateNetworkOrigin(value: string): boolean {
  try {
    const url = new URL(value), host = url.hostname;
    if (url.origin !== value || !["http:", "https:"].includes(url.protocol)) return false;
    if (["localhost", "127.0.0.1", "[::1]"].includes(host)) return true;
    const parts = host.split(".").map(Number);
    return parts.length === 4 && parts.every(part => Number.isInteger(part) && part >= 0 && part <= 255) &&
      (parts[0] === 10 || parts[0] === 192 && parts[1] === 168 || parts[0] === 172 && parts[1]! >= 16 && parts[1]! <= 31);
  } catch { return false; }
}
