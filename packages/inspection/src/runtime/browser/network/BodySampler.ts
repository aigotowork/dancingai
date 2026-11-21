/** @aiPurpose Sample finite local text/JSON beside the application stream, with one recorder's budget and cancellation lifetime. */
import type { NetworkBodyResult, NetworkCapturePolicy } from "@dancingai/inspection-contracts/values";
import type { NetworkCaptureOptions } from "../contracts.js";
import type { XMLHttpRequestLike } from "../realm.js";

interface BodySample {
  readonly current: NetworkBodyResult;
  readonly done?: Promise<NetworkBodyResult>;
}

/** Internal owner of body sampling, never the application's request/response stream. */
export class BodySampler {
  readonly policy: NetworkCapturePolicy;
  readonly #now: () => number;
  readonly #active = new Set<() => void>();
  #used = 0;
  #disposed = false;

  constructor(options: NetworkCaptureOptions | undefined, now: () => number) {
    this.#now = now;
    this.policy = Object.freeze({
      version: 1,
      request: options?.request === true,
      response: options?.response === true,
      maxBodyBytes: limit(options?.maxBodyBytes, 4096, 61_440),
      maxTotalBytes: limit(options?.maxTotalBytes, 65_536, 1_048_576),
      maxConcurrentReads: limit(options?.maxConcurrentReads, 4, 16),
      timeoutMs: limit(options?.timeoutMs, 250, 5000),
      urlIncludes: selection(options?.urlIncludes),
      methods: selection(options?.methods).map((value) => value.toUpperCase()),
    });
    Object.freeze(this.policy.methods);
  }

  dispose(): void {
    this.#disposed = true;
    for (const cancel of this.#active) cancel();
  }

  request(body: unknown, url: string, method: string, requestInput = false): BodySample {
    const skip = this.#skip("request", url, method);
    if (skip) return skip;
    if (requestInput) return this.#result("unavailable", "request-stream-not-sampled");
    if (body === undefined || body === null) return this.#text("");
    if (typeof body === "string") return this.#text(body);
    // Do not invoke arbitrary body coercion, consume a Request or tee an input stream.
    if (body instanceof URLSearchParams)
      return this.#text(body.toString(), "application/x-www-form-urlencoded");
    return this.#result("unavailable", "unsupported-request-body");
  }

  fetch(response: unknown, url: string, method: string): BodySample {
    const skip = this.#skip("response", url, method);
    if (skip) return skip;
    if (!response) return this.#result("unavailable", "no-response");
    try {
      const original = response as Response;
      if (original.type === "opaque" || original.type === "opaqueredirect")
        return this.#result("unavailable", "opaque-response");
      const mediaType = original.headers?.get("content-type")?.slice(0, 128);
      if (!supported(mediaType))
        return this.#result("unavailable", "unsupported-media-type", mediaType);
      if (original.body === null) return this.#text("", mediaType);
      if (original.bodyUsed || original.body?.locked)
        return this.#result("unavailable", "body-already-consumed", mediaType);
      const refused = this.#admission(mediaType);
      if (refused) return refused;
      const clone = original.clone();
      if (!clone.body) return this.#text("", mediaType);
      return this.#stream(clone.body, mediaType);
    } catch {
      return this.#result("failed", "response-read-failed");
    }
  }

  xhr(xhr: XMLHttpRequestLike, url: string, method: string, outcome: string): BodySample {
    const skip = this.#skip("response", url, method);
    if (skip) return skip;
    try {
      if (outcome === "aborted" || xhr.status === 0)
        return this.#result("unavailable", "no-response");
      const mediaType = xhr.getResponseHeader?.("content-type")?.slice(0, 128);
      if (!supported(mediaType))
        return this.#result("unavailable", "unsupported-media-type", mediaType);
      switch (xhr.responseType ?? "") {
        case "":
        case "text":
          return typeof xhr.responseText === "string"
            ? this.#text(xhr.responseText, mediaType)
            : this.#result("unavailable", "response-text-unavailable", mediaType);
        case "json": {
          // XHR JSON is already decoded; null cannot distinguish valid null, empty or parse failure.
          if (xhr.response === null)
            return this.#result("unavailable", "xhr-json-null-ambiguous", mediaType);
          let remaining = this.policy.maxBodyBytes * 2;
          try {
            const text = JSON.stringify(xhr.response, (key, value: unknown) => {
              remaining -= key.length + (typeof value === "string" ? value.length : 1);
              if (remaining < 0) throw new RangeError("json-budget");
              return value;
            });
            return typeof text === "string"
              ? this.#text(text, mediaType ?? "application/json")
              : this.#result("unavailable", "xhr-json-unavailable", mediaType);
          } catch {
            return this.#result("unavailable", "xhr-json-serialization-budget", mediaType);
          }
        }
        case "blob": {
          const refused = this.#admission(mediaType);
          if (refused) return refused;
          const blob = xhr.response as Blob;
          return this.#stream(blob.stream(), mediaType);
        }
        default:
          return this.#result("unavailable", "unsupported-response-type", mediaType);
      }
    } catch {
      return this.#result("failed", "response-read-failed");
    }
  }

  #skip(direction: "request" | "response", url: string, method: string): BodySample | undefined {
    if (!this.policy[direction]) return this.#result("disabled", "direction-disabled");
    if (
      (this.policy.methods.length && !this.policy.methods.includes(method)) ||
      (this.policy.urlIncludes.length &&
        !this.policy.urlIncludes.some((part) => url.includes(part)))
    )
      return this.#result("disabled", "outside-scope");
    if (this.#disposed) return this.#result("unavailable", "disposed");
    return undefined;
  }

  #admission(mediaType?: string): BodySample | undefined {
    if (this.#used >= this.policy.maxTotalBytes)
      return this.#result("unavailable", "total-byte-budget", mediaType);
    if (this.#active.size >= this.policy.maxConcurrentReads)
      return this.#result("unavailable", "concurrency-budget", mediaType);
    return undefined;
  }

  #result(state: NetworkBodyResult["state"], reason: string, mediaType?: string): BodySample {
    const time = this.#now();
    return {
      current: {
        state,
        capturedBytes: 0,
        startedAt: time,
        finishedAt: time,
        reason,
        ...(mediaType ? { mediaType } : {}),
      },
    };
  }

  #text(text: string, mediaType?: string): BodySample {
    const time = this.#now();
    const cap = Math.min(this.policy.maxBodyBytes, this.policy.maxTotalBytes - this.#used);
    if (cap === 0 && text.length)
      return this.#result("unavailable", "total-byte-budget", mediaType);
    // Bound encoding allocation even if the already materialized application string is enormous.
    const bytes = new TextEncoder().encode(text.slice(0, cap + 1));
    const truncated = bytes.length > cap || text.length > cap + 1;
    const prefix = utf8Prefix(bytes.subarray(0, cap));
    const count = new TextEncoder().encode(prefix).length;
    this.#used += count;
    return {
      current: {
        state: truncated ? "truncated" : count ? "complete" : "empty",
        startedAt: time,
        finishedAt: this.#now(),
        capturedBytes: count,
        text: prefix,
        ...(!truncated
          ? { totalBytes: count }
          : { reason: cap < this.policy.maxBodyBytes ? "total-byte-budget" : "body-byte-budget" }),
        ...(mediaType ? { mediaType } : {}),
      },
    };
  }

  #stream(stream: ReadableStream<Uint8Array>, mediaType?: string): BodySample {
    const startedAt = this.#now();
    const deadline = Date.now() + this.policy.timeoutMs;
    const reader = stream.getReader();
    const chunks: Uint8Array[] = [];
    let count = 0;
    let settled = false;
    let resolve!: (result: NetworkBodyResult) => void;
    const done = new Promise<NetworkBodyResult>((accept) => {
      resolve = accept;
    });
    const finish = (state: NetworkBodyResult["state"], reason?: string): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      this.#active.delete(cancel);
      if (state !== "complete") {
        // A tee cancellation may wait for the business branch. Never await it.
        try {
          void reader.cancel().catch(() => {});
        } catch {
          /* Browser-owned stream. */
        }
      }
      try {
        reader.releaseLock();
      } catch {
        /* A pending read settles independently. */
      }
      const bytes = new Uint8Array(count);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.length;
      }
      let text: string;
      try {
        text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes, {
          stream: state !== "complete",
        });
      } catch {
        state = "failed";
        reason = "invalid-utf8";
        text = "";
      }
      const capturedBytes = new TextEncoder().encode(text).length;
      resolve({
        state: state === "complete" && count === 0 ? "empty" : state,
        startedAt,
        finishedAt: this.#now(),
        capturedBytes,
        text,
        ...(state === "complete" ? { totalBytes: count } : {}),
        ...(reason ? { reason } : {}),
        ...(mediaType ? { mediaType } : {}),
      });
    };
    const cancel = (): void => finish("unavailable", "disposed");
    const timer = setTimeout(
      () => finish(count ? "truncated" : "unavailable", "deadline"),
      this.policy.timeoutMs,
    );
    this.#active.add(cancel);
    void (async () => {
      try {
        while (!settled) {
          if (Date.now() >= deadline) {
            finish(count ? "truncated" : "unavailable", "deadline");
            return;
          }
          const next = await reader.read();
          if (settled) return;
          if (next.done) {
            finish("complete");
            return;
          }
          const cap = Math.min(
            this.policy.maxBodyBytes - count,
            this.policy.maxTotalBytes - this.#used,
          );
          const selected = next.value.subarray(0, cap).slice();
          if (selected.length) chunks.push(selected);
          count += selected.length;
          this.#used += selected.length;
          if (next.value.length > cap) {
            finish(
              "truncated",
              count >= this.policy.maxBodyBytes ? "body-byte-budget" : "total-byte-budget",
            );
            return;
          }
        }
      } catch {
        finish("failed", "stream-read-failed");
      }
    })();
    return {
      current: {
        state: "pending",
        startedAt,
        capturedBytes: 0,
        ...(mediaType ? { mediaType } : {}),
      },
      done,
    };
  }
}

function limit(value: number | undefined, fallback: number, max: number): number {
  return value !== undefined && Number.isFinite(value) && value >= 1
    ? Math.min(Math.floor(value), max)
    : fallback;
}
function selection(value: readonly string[] | undefined): readonly string[] {
  return Object.freeze(
    (value ?? [])
      .filter((item) => typeof item === "string")
      .slice(0, 16)
      .map((item) => item.slice(0, 128)),
  );
}
function supported(type: string | undefined | null): boolean {
  return (
    !type ||
    /^text\//i.test(type) ||
    /^(application\/(json|[^;]+\+json|x-www-form-urlencoded))(;|$)/i.test(type)
  );
}
function utf8Prefix(bytes: Uint8Array): string {
  // Streaming decode omits an incomplete trailing code point rather than inventing bytes.
  return new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes, { stream: true });
}
