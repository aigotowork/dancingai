import {PersistedIssueAssetSchema, IssueAssetLocatorSchema} from "../schema/service.js";
/** Pure P04 guards. Server proves canonical membership and cryptographic/decoded image facts. */

import {
  isGetIssueScreenshotResult,
  MAX_ISSUE_SCREENSHOT_BASE64_LENGTH,
  MAX_ISSUE_SCREENSHOT_DIMENSION,
  MAX_ISSUE_SCREENSHOT_PIXELS,
} from "../issue/screenshot.js";
import { RPC_METHODS } from "../transport/catalog.js";
import type {
  IssueAssetLocator,
  IssueAssetMethod,
  IssueAssetMethodContractMap,
  IssueAssetProducerResult,
  PersistedIssueAsset,
} from "./asset-model.js";
import type { SaasResultContext } from "./model.js";
import { id, record, time } from "./validation.js";

export const MAX_ISSUE_ASSET_BYTES = (MAX_ISSUE_SCREENSHOT_BASE64_LENGTH / 4) * 3;
const locatorKeys = [
  "projectId",
  "reviewSessionId",
  "runtimeSessionId",
  "issueId",
  "referenceId",
] as const;
const assetKeys = [
  ...locatorKeys,
  "assetId",
  "availability",
  "mimeType",
  "sha256",
  "byteLength",
  "width",
  "height",
  "capturedAt",
] as const;
const assetMethods: readonly string[] = [
  RPC_METHODS.persistIssueScreenshot,
  RPC_METHODS.getIssueAsset,
  RPC_METHODS.readIssueAsset,
  RPC_METHODS.removeIssueAsset,
];

export function isIssueAssetMethod(value: unknown): value is IssueAssetMethod {
  return typeof value === "string" && assetMethods.includes(value);
}
export function checkIssueAssetLocatorConstraints(value: unknown): value is IssueAssetLocator {
  return record(value, locatorKeys) && locatorFields(value);
}
export function checkPersistedIssueAssetConstraints(value: unknown): value is PersistedIssueAsset {
  return (
    record(value, assetKeys) &&
    locatorFields(value) &&
    id(value.assetId) &&
    value.availability === "ready" &&
    (value.mimeType === "image/png" || value.mimeType === "image/webp") &&
    typeof value.sha256 === "string" &&
    /^[a-f0-9]{64}$/.test(value.sha256) &&
    time(value.byteLength) &&
    value.byteLength > 0 &&
    value.byteLength <= MAX_ISSUE_ASSET_BYTES &&
    dimension(value.width) &&
    dimension(value.height) &&
    value.width * value.height <= MAX_ISSUE_SCREENSHOT_PIXELS &&
    time(value.capturedAt)
  );
}
/** Strengthens the unchanged live getter with independently selected original project and realm. */
export function isIssueAssetProducerResult(
  value: unknown,
  locator: IssueAssetLocator,
): value is IssueAssetProducerResult {
  return (
    checkIssueAssetLocatorConstraints(locator) &&
    isGetIssueScreenshotResult(
      value,
      { issueId: locator.issueId, referenceId: locator.referenceId },
      locator.runtimeSessionId,
    ) &&
    value.status === "found" &&
    value.projectId === locator.projectId &&
    base64ByteLength(value.base64) !== undefined
  );
}
export function isIssueAssetParams<M extends IssueAssetMethod>(
  method: M,
  value: unknown,
): value is IssueAssetMethodContractMap[M]["params"] {
  if (!isIssueAssetMethod(method)) return false;
  const keys = requestKeys(method);
  return (
    record(value, keys) &&
    locatorFields(value) &&
    (!keys.includes("assetId") || id(value.assetId)) &&
    (!keys.includes("mutationId") || id(value.mutationId))
  );
}
/** Read success requires an independently captured ready descriptor; all its fields are immutable. */
export function isIssueAssetResult<M extends IssueAssetMethod>(
  method: M,
  value: unknown,
  params: IssueAssetMethodContractMap[M]["params"],
  context: SaasResultContext,
): value is IssueAssetMethodContractMap[M]["result"] {
  if (
    !isIssueAssetParams(method, params) ||
    !id(context.projectId) ||
    (params as import("./asset-model.js").IssueAssetLocator).projectId !== context.projectId
  )
    return false;
  const keys = requestKeys(method);
  if (
    !record(value, [...keys, "status", "asset", "base64", "reason"]) ||
    !keys.every((key) => value[key] === (params as unknown as Record<string, unknown>)[key])
  )
    return false;
  const exact = (...extra: string[]) => record(value, [...keys, "status", ...extra]);
  if (method === RPC_METHODS.removeIssueAsset) return value.status === "removed" && exact();
  if (value.status === "not-found") return method !== RPC_METHODS.persistIssueScreenshot && exact();
  if (value.status === "unavailable") {
    if (!exact("reason")) return false;
    if (method === RPC_METHODS.persistIssueScreenshot)
      return (
        value.reason === "session-unavailable" ||
        value.reason === "artifact-unavailable" ||
        value.reason === "storage-unavailable"
      );
    return (
      method === RPC_METHODS.readIssueAsset &&
      (value.reason === "object-unavailable" || value.reason === "storage-unavailable")
    );
  }
  const status = method === RPC_METHODS.persistIssueScreenshot ? "stored" : "found";
  if (
    value.status !== status ||
    !checkPersistedIssueAssetConstraints(value.asset) ||
    !sameLocator(value.asset, params as import("./asset-model.js").IssueAssetLocator)
  )
    return false;
  if (method !== RPC_METHODS.readIssueAsset) return exact("asset");
  const asset = value.asset;
  return (
    exact("asset", "base64") &&
    asset.assetId === value.assetId &&
    checkPersistedIssueAssetConstraints(context.asset) &&
    assetKeys.every((key) => asset[key] === context.asset?.[key]) &&
    base64ByteLength(value.base64) === asset.byteLength
  );
}
function locatorFields(value: Record<string, unknown>): boolean {
  return locatorKeys.every((key) => id(value[key]));
}
function sameLocator(left: IssueAssetLocator, right: IssueAssetLocator): boolean {
  return locatorKeys.every((key) => left[key] === right[key]);
}
function requestKeys(method: IssueAssetMethod): string[] {
  const keys: string[] = [...locatorKeys];
  if (method === RPC_METHODS.readIssueAsset || method === RPC_METHODS.removeIssueAsset)
    keys.push("assetId");
  if (method === RPC_METHODS.persistIssueScreenshot || method === RPC_METHODS.removeIssueAsset)
    keys.push("mutationId");
  return keys;
}
function dimension(value: unknown): value is number {
  return time(value) && value > 0 && value <= MAX_ISSUE_SCREENSHOT_DIMENSION;
}
/** Validate canonical padding without decoding or allocating another copy of the image. */
function base64ByteLength(value: unknown): number | undefined {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > MAX_ISSUE_SCREENSHOT_BASE64_LENGTH ||
    value.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]*={0,2}$/.test(value)
  )
    return undefined;
  const padding = value.endsWith("==") ? 2 : value.endsWith("=") ? 1 : 0;
  if (padding) {
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    const last = alphabet.indexOf(value[value.length - padding - 1] ?? "=");
    if (last < 0 || (last & (padding === 2 ? 15 : 3)) !== 0) return undefined;
  }
  return (value.length / 4) * 3 - padding;
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isPersistedIssueAsset(value: unknown): value is PersistedIssueAsset {
  try {return checkPersistedIssueAssetConstraints(value) && PersistedIssueAssetSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isIssueAssetLocator(value: unknown): value is IssueAssetLocator {
  try {return checkIssueAssetLocatorConstraints(value) && IssueAssetLocatorSchema.safeParse(value).success;} catch {return false;}
}
