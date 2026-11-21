import { createHash } from "node:crypto";
import { type GetIssueScreenshotResult, isGetIssueScreenshotResult } from "@dancingai/inspection-contracts/protocol";
import { ServerServiceError } from "../domain/service-failure.js";
import type { BlobMetadata } from "./operations-contracts.js";

/** Validate the existing producer contract and binary container header; this is not an image decoder. */
export function screenshotBytes(input: Extract<GetIssueScreenshotResult, { status: "found" }>): {
  bytes: Uint8Array;
  metadata: BlobMetadata;
} {
  if (
    !input ||
    !isGetIssueScreenshotResult(
      input,
      { issueId: input.issueId, referenceId: input.referenceId },
      input.sessionId,
    ) ||
    input.status !== "found"
  )
    throw new ServerServiceError("invalid-input");
  const bytes = Buffer.from(input.base64, "base64");
  if (bytes.length === 0 || bytes.length > 196608 || bytes.toString("base64") !== input.base64)
    throw new ServerServiceError("invalid-input");
  const dimensions = imageDimensions(bytes, input.mimeType);
  if (!dimensions || dimensions[0] !== input.width || dimensions[1] !== input.height)
    throw new ServerServiceError(
      "invalid-input",
      "Image header does not match screenshot metadata",
    );
  return {
    bytes,
    metadata: { mimeType: input.mimeType, byteLength: bytes.length, sha256: digestBytes(bytes) },
  };
}
export function digestBytes(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}
function imageDimensions(bytes: Buffer, mime: string): [number, number] | undefined {
  if (mime === "image/png") {
    if (
      bytes.length < 33 ||
      bytes.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a" ||
      bytes.readUInt32BE(8) !== 13 ||
      bytes.toString("ascii", 12, 16) !== "IHDR"
    )
      return;
    return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
  }
  if (
    bytes.length < 30 ||
    bytes.toString("ascii", 0, 4) !== "RIFF" ||
    bytes.toString("ascii", 8, 12) !== "WEBP" ||
    bytes.readUInt32LE(4) + 8 !== bytes.length
  )
    return;
  const chunk = bytes.toString("ascii", 12, 16);
  if (chunk === "VP8X") return [bytes.readUIntLE(24, 3) + 1, bytes.readUIntLE(27, 3) + 1];
  if (chunk === "VP8 " && bytes.subarray(23, 26).toString("hex") === "9d012a")
    return [bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff];
  if (chunk === "VP8L" && bytes[20] === 0x2f) {
    const bits = bytes.readUInt32LE(21);
    return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1];
  }
}
