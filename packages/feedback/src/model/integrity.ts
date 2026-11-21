import type { Brand } from "./types.js";

/** @aiPurpose Identifies actual frozen allowed bytes. @aiUsage Parse with asByteDigest; a valid format does not prove a hash matches bytes. */
export type ByteDigest = Brand<`sha256:${string}`, "ByteDigest">;

/** @aiPurpose Describes the exact byte representation independently of selectors. @aiUsage Preserve encoding, newline and BOM facts; JSON requires an explicit serialization rule and separately frozen bytes. */
export type ByteRepresentation =
  | { readonly kind: "binary" }
  | { readonly kind: "text"; readonly encoding: "utf-8" | "utf-16le" | "utf-16be"; readonly newline: "lf" | "crlf" | "cr" | "mixed" | "none"; readonly bom: boolean }
  | { readonly kind: "json"; readonly encoding: "utf-8"; readonly serialization: string };

/** @aiPurpose Records the digest and size of the final permitted representation. @aiUsage Hash after redaction; byteLength is a nonnegative safe integer, never a string length. */
export type ByteManifest = {
  readonly digest: ByteDigest;
  readonly byteLength: number;
  readonly mediaType: string;
  readonly representation: ByteRepresentation;
};

/** @aiPurpose Validates the single supported content digest format. @aiUsage Reject illustrative hashes, uppercase hex and other algorithms at the boundary. */
export function asByteDigest(value: unknown): ByteDigest {
  if (typeof value !== "string" || value.length !== 71 || !/^sha256:[0-9a-f]{64}$/.test(value)) {
    throw new TypeError("digest must be sha256: followed by 64 lowercase hexadecimal digits");
  }
  return value as ByteDigest;
}

/** @aiPurpose Derives lossless inline UTF-8 representation facts without acquiring or hashing bytes. @aiUsage Internal value check; BOM-bearing text must use an explicitly frozen blob representation. */
export function inlineTextFacts(text: string): { readonly byteLength: number; readonly representation: Extract<ByteRepresentation, { readonly kind: "text" }> } {
  if (text.startsWith("\uFEFF")) throw new TypeError("inline-text manifest uses UTF-8 without BOM; freeze BOM-bearing bytes explicitly");
  let byteLength = 0;
  for (const character of text) {
    const point = character.codePointAt(0)!;
    if (point >= 0xd800 && point <= 0xdfff) throw new TypeError("inline-text cannot replace unpaired surrogates");
    byteLength += point <= 0x7f ? 1 : point <= 0x7ff ? 2 : point <= 0xffff ? 3 : 4;
  }
  const newlines = new Set(text.match(/\r\n|\r|\n/g) ?? []);
  const newline = newlines.size === 0 ? "none" : newlines.size > 1 ? "mixed" : newlines.has("\r\n") ? "crlf" : newlines.has("\r") ? "cr" : "lf";
  return { byteLength, representation: { kind: "text", encoding: "utf-8", newline, bom: false } };
}
