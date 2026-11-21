import { createHmac } from "node:crypto";
import type { BlobMetadata, BlobStore } from "../application/operations-contracts.js";
import { digestBytes } from "../application/screenshot-bytes.js";
import { ServerServiceError } from "../domain/service-failure.js";
import { assertBlobKey } from "./blob-filesystem.js";
import { requestBytes } from "./http-bytes.js";

export interface S3BlobStoreOptions {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string;
  /** Explicit disposable compatible-service option; only loopback HTTP is permitted. */
  allowInsecureLoopback?: boolean;
  ca?: string;
}
const encode = (part: string) =>
  encodeURIComponent(part).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
const hmac = (key: string | Uint8Array, value: string) =>
  createHmac("sha256", key).update(value).digest();

/** Actual path-style S3 Signature V4 adapter: private PUT/GET/HEAD/DELETE, no public URL. */
export function createS3BlobStore(options: S3BlobStoreOptions): BlobStore {
  const endpoint = new URL(options.endpoint);
  if (
    endpoint.username ||
    endpoint.password ||
    endpoint.search ||
    endpoint.hash ||
    endpoint.pathname !== "/" ||
    (endpoint.protocol !== "https:" &&
      !(
        endpoint.protocol === "http:" &&
        options.allowInsecureLoopback &&
        ["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname)
      )) ||
    !/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(options.bucket) ||
    !/^[a-z0-9-]{1,64}$/.test(options.region) ||
    !/^[A-Za-z0-9_-]{1,256}$/.test(options.accessKeyId) ||
    !options.secretAccessKey ||
    options.secretAccessKey.length > 4096 ||
    (options.sessionToken !== undefined &&
      (!options.sessionToken ||
        options.sessionToken.length > 8192 ||
        /[\r\n]/.test(options.sessionToken)))
  )
    throw new ServerServiceError("invalid-input", "Invalid private S3 configuration");
  const call = async (
    method: string,
    key: string,
    signal: AbortSignal,
    bytes?: Uint8Array,
    metadata?: BlobMetadata,
    maxBytes = 4096,
  ) => {
    assertBlobKey(key);
    signal.throwIfAborted();
    const url = new URL(
      `/${encode(options.bucket)}/${key.split("/").map(encode).join("/")}`,
      endpoint,
    );
    const timestamp = new Date().toISOString().replace(/[:-]|\.\d{3}/g, "");
    const date = timestamp.slice(0, 8);
    const payloadHash = digestBytes(bytes ?? new Uint8Array());
    const headers: Record<string, string> = {
      host: url.host,
      "x-amz-date": timestamp,
      "x-amz-content-sha256": payloadHash,
    };
    if (options.sessionToken) headers["x-amz-security-token"] = options.sessionToken;
    if (metadata) {
      headers["content-type"] = metadata.mimeType;
      headers["x-amz-meta-sha256"] = metadata.sha256;
      headers["x-amz-checksum-sha256"] = Buffer.from(metadata.sha256, "hex").toString("base64");
    }
    const names = Object.keys(headers).sort();
    const signedHeaders = names.join(";");
    const canonical = [
      method,
      url.pathname,
      "",
      names.map((name) => `${name}:${headers[name]?.trim()}\n`).join(""),
      signedHeaders,
      payloadHash,
    ].join("\n");
    const scope = `${date}/${options.region}/s3/aws4_request`;
    const signingKey = hmac(
      hmac(hmac(hmac(`AWS4${options.secretAccessKey}`, date), options.region), "s3"),
      "aws4_request",
    );
    const signature = hmac(
      signingKey,
      `AWS4-HMAC-SHA256\n${timestamp}\n${scope}\n${digestBytes(Buffer.from(canonical))}`,
    ).toString("hex");
    headers.authorization = `AWS4-HMAC-SHA256 Credential=${options.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
    if (bytes) headers["content-length"] = String(bytes.length);
    const response = await requestBytes(
      url,
      { method, headers, ...(options.ca ? { ca: options.ca } : {}) },
      bytes,
      maxBytes,
      signal,
    );
    if (response.status !== 404 && (response.status < 200 || response.status >= 300))
      throw new ServerServiceError("unavailable", "S3 operation failed");
    return response;
  };
  return {
    async put(key, input, metadata, signal) {
      const bytes = Uint8Array.from(input);
      if (
        bytes.length < 1 ||
        bytes.length > 196608 ||
        bytes.length !== metadata.byteLength ||
        digestBytes(bytes) !== metadata.sha256
      )
        throw new ServerServiceError("invalid-input");
      if ((await call("PUT", key, signal, bytes, metadata)).status === 404)
        throw new ServerServiceError("unavailable");
    },
    async head(key, signal) {
      const response = await call("HEAD", key, signal);
      if (response.status === 404) return;
      const byteLength = Number(response.headers["content-length"]);
      const mimeType = response.headers["content-type"];
      const sha256 = response.headers["x-amz-meta-sha256"];
      if (
        !Number.isSafeInteger(byteLength) ||
        byteLength < 1 ||
        byteLength > 196608 ||
        !["image/png", "image/webp"].includes(String(mimeType)) ||
        typeof sha256 !== "string" ||
        !/^[a-f0-9]{64}$/.test(sha256)
      )
        throw new ServerServiceError("unavailable", "Invalid S3 object metadata");
      return { byteLength, mimeType: mimeType as BlobMetadata["mimeType"], sha256 };
    },
    async read(key, maxBytes, signal) {
      if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > 196608)
        throw new ServerServiceError("invalid-input");
      const response = await call("GET", key, signal, undefined, undefined, maxBytes);
      return response.status === 404 ? undefined : response.bytes;
    },
    async delete(key, signal) {
      await call("DELETE", key, signal);
    },
  };
}
