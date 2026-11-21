import { createHash } from 'node:crypto';
import { asByteDigest, parseContract } from '@dancingai/feedback/history-model';
import type { ByteManifest, ByteRepresentation, ByteDigest } from '@dancingai/feedback/history-model';
import { readFileSync } from 'node:fs';
const metadata: { readonly version: string } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
import { captureFrozenText, inspectText } from './text.js';
import type { CaptureFacts, FrozenTextInput, SourceResult } from './index.js';

/** @aiPurpose Publishes the actual Sources package release version. @aiUsage Adapters use it as runtime sourceVersion, separately from their profile and SDK contract versions. */
export const SOURCE_PACKAGE_VERSION: string = metadata.version;

/** @aiPurpose Hashes the exact supplied byte sequence using Node crypto. @aiUsage Apply after filtering/redaction and before staging; no encoding or normalization occurs. */
export function hashBytes(bytes: Uint8Array): ByteDigest {
  return asByteDigest(`sha256:${createHash('sha256').update(bytes).digest('hex')}`);
}

/** @aiPurpose Creates canonical integrity metadata for explicitly represented bytes. @aiUsage The caller owns the representation declaration; this utility does not decode or infer it. */
export function manifestForBytes(bytes: Uint8Array, mediaType: string, representation: ByteRepresentation): ByteManifest {
  const manifest = { digest: hashBytes(bytes), byteLength: bytes.byteLength, mediaType, representation: structuredClone(representation) };
  const parsed = parseContract('byteManifest', manifest);
  if (!parsed.ok) throw new TypeError(parsed.error.message);
  return manifest;
}

/** @aiPurpose Encodes validated frozen text without losing BOM, Unicode or newlines. @aiUsage This returns owned bytes and their canonical manifest; unpaired surrogates fail before encoding. */
export function freezeUtf8Text(text: string, mediaType: string): { readonly bytes: Uint8Array; readonly manifest: ByteManifest } {
  const facts = inspectText(text), bytes = new TextEncoder().encode(text);
  return { bytes, manifest: manifestForBytes(bytes, mediaType, facts.representation) };
}

/** @aiPurpose Provides the shared exact-byte capture implementation for CLI and desktop VSCode. @aiUsage Pass already-permitted frozen text; this helper performs no file/editor acquisition or project writes. */
export function captureFrozenTextNode(input: FrozenTextInput): Promise<SourceResult<CaptureFacts>> {
  return captureFrozenText(input, async bytes => hashBytes(bytes));
}
