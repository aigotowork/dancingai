import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { ServerServiceError } from "../domain/service-failure.js";
import { requestBytes } from "./http-bytes.js";

export interface WebhookNetworkOptions {
  /** Explicit operator exception for trusted private destinations; default denies private addresses. */
  privateHostAllowlist?: readonly string[];
  ca?: string;
}
export function webhookUrl(value: string): URL {
  if (typeof value !== "string" || value.length > 2048)
    throw new ServerServiceError("invalid-input");
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.hash || url.href !== value)
    throw new ServerServiceError("invalid-input", "Webhook requires a canonical HTTPS URL");
  return url;
}
function publicAddress(address: string): boolean {
  if (isIP(address) === 4) {
    const [a = 0, b = 0, c = 0] = address.split(".").map(Number);
    return !(
      a === 0 ||
      a === 10 ||
      a === 127 ||
      a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && (b === 168 || b === 0 || (b === 88 && c === 99))) ||
      (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
      (a === 203 && b === 0 && c === 113)
    );
  }
  if (isIP(address) === 6) {
    const [first = 0, second = 0] = address
      .split(":")
      .slice(0, 2)
      .map((part) => Number.parseInt(part || "0", 16));
    return (
      first >= 0x2000 &&
      first <= 0x3fff &&
      first !== 0x2002 &&
      !(first === 0x2001 && (second <= 0x1ff || second === 0xdb8))
    );
  }
  return false;
}
/** Resolve once, validate every address and pin the validated connection; never follow redirects. */
export async function sendWebhook(
  url: URL,
  bytes: Uint8Array,
  headers: Record<string, string>,
  signal: AbortSignal,
  options: WebhookNetworkOptions,
): Promise<void> {
  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  signal.throwIfAborted();
  const addresses = isIP(hostname)
    ? [{ address: hostname, family: isIP(hostname) }]
    : await new Promise<{ address: string; family: number }[]>((resolve, reject) => {
        const abort = () => reject(signal.reason);
        signal.addEventListener("abort", abort, { once: true });
        lookup(hostname, { all: true, verbatim: true })
          .then(resolve, reject)
          .finally(() => signal.removeEventListener("abort", abort));
        if (signal.aborted) abort();
      });
  if (
    !Array.isArray(addresses) ||
    !addresses.length ||
    addresses.length > 16 ||
    (!options.privateHostAllowlist?.includes(hostname) &&
      addresses.some((result) => !publicAddress(result.address)))
  )
    throw new ServerServiceError("unavailable", "Webhook destination is outside network policy");
  const selected = addresses[0];
  if (!selected) throw new ServerServiceError("unavailable");
  const result = await requestBytes(
    url,
    {
      method: "POST",
      family: selected.family,
      headers: {
        ...headers,
        "content-type": "application/json",
        "content-length": String(bytes.length),
      },
      lookup: (_hostname, _options, callback) => callback(null, selected.address, selected.family),
      ...(options.ca ? { ca: options.ca } : {}),
    },
    bytes,
    4096,
    signal,
  );
  if (result.status < 200 || result.status >= 300)
    throw new ServerServiceError("unavailable", "Webhook destination rejected delivery");
}
