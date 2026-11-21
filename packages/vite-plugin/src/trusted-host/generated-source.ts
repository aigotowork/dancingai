import type { TrustedDevelopmentBrowserOptions } from "./contracts.js";

/** Generate only the public binding and browser-owned cancellation lifecycle. */
export function createTrustedAcquisitionSource(options: TrustedDevelopmentBrowserOptions): string {
  // Explicit projection prevents accidental serialization of either trusted Node callback.
  const config = { allowLanHttp: options.allowLanHttp === true, binding: options.binding, deadlineMs: options.deadlineMs };
  return `const __dancingaiAuthenticationLifecycle = (${browserAuthentication.toString()})(${JSON.stringify(config)}${options.tokenStorageOrigin ? ", __dancingaiTokenAccess" : ""});`;
}

/** Generate a separate Client supplier with its own Document selector and cancellation. */
export function createPageClientAcquisitionSource(options: TrustedDevelopmentBrowserOptions): string {
  const config = {allowLanHttp: options.allowLanHttp === true, binding: options.pageClient!.binding, deadlineMs: options.deadlineMs, path: "/__dancingai/client-ticket"};
  return `const __dancingaiPageAuthenticationLifecycle = (${browserAuthentication.toString()})(${JSON.stringify(config)}${options.tokenStorageOrigin ? ", __dancingaiTokenAccess" : ""});`;
}

/** Self-contained browser program, serialized after TypeScript erasure. No Node imports. */
function browserAuthentication(
  config: {binding: TrustedDevelopmentBrowserOptions["binding"] | NonNullable<TrustedDevelopmentBrowserOptions["pageClient"]>["binding"]; deadlineMs: number; path?: string; allowLanHttp?: boolean},
  tokenAccess?: {acquire(path: string, documentId: string, signal: AbortSignal, deadlineMs: number): Promise<unknown>; connected(): void},
) {
  const binding = Object.freeze({ ...config.binding });
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 15) | 64; bytes[8] = (bytes[8]! & 63) | 128;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
  const documentId = `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
  const lifetime = new AbortController();
  const attempts = new Set<AbortController>();
  let prepared: unknown;
  let notice: HTMLElement | undefined;
  const removeNotice = () => { notice?.remove(); notice = undefined; };
  function showNotice() {
    if (!globalThis.document?.body) return;
    removeNotice();
    notice = document.createElement("aside");
    notice.dataset.dancingaiApproval = binding.role;
    notice.setAttribute("role", "status");
    notice.style.cssText = "position:fixed;left:16px;bottom:16px;z-index:2147483647;max-width:480px;padding:12px;color:#0f172a;background:#f8fafc;border:1px solid #94a3b8;border-radius:8px;font:13px/1.5 system-ui;overflow-wrap:anywhere";
    notice.textContent = `DancingAI: approve ${binding.role} Document ${documentId} in your local terminal. Project: ${binding.projectId}. Origin: ${binding.origin}. Waiting up to ${config.deadlineMs / 1000}s.`;
    document.body.append(notice);
  }
  const failure = () => new Error("DancingAI authenticated startup unavailable");
  if (globalThis.location.origin !== binding.origin) throw failure();

  function dispose() {
    lifetime.abort();
    for (const controller of attempts) controller.abort();
    attempts.clear();
    removeNotice();
  }

  async function bounded<T>(
    work: (signal: AbortSignal) => Promise<T>,
    parent?: AbortSignal,
    timeout = config.deadlineMs,
  ): Promise<T> {
    const controller = new AbortController();
    const abort = () => controller.abort();
    let rejectAbort: (() => void) | undefined;
    const cancelled = new Promise<never>((_resolve, reject) => {
      rejectAbort = () => reject(failure());
    });
    const onAbort = () => rejectAbort?.();
    controller.signal.addEventListener("abort", onAbort, { once: true });
    parent?.addEventListener("abort", abort, { once: true });
    lifetime.signal.addEventListener("abort", abort, { once: true });
    attempts.add(controller);
    const timer = setTimeout(abort, timeout);
    try {
      if (parent?.aborted || lifetime.signal.aborted) abort();
      return await Promise.race([
        cancelled,
        controller.signal.aborted ? cancelled : work(controller.signal),
      ]);
    } catch {
      throw failure();
    } finally {
      clearTimeout(timer);
      controller.signal.removeEventListener("abort", onAbort);
      parent?.removeEventListener("abort", abort);
      lifetime.signal.removeEventListener("abort", abort);
      attempts.delete(controller);
      controller.abort();
    }
  }

  async function acquireTicket(request: { binding: unknown; signal: AbortSignal }) {
    // Client supplies the captured binding; only the frozen host binding goes into installation.
    if (
      !request.binding ||
      typeof request.binding !== "object" ||
      Object.keys(request.binding).length !== Object.keys(binding).length ||
      Object.entries(binding).some(
        ([key, value]) => Reflect.get(request.binding as object, key) !== value,
      )
    )
      throw failure();
    if (prepared !== undefined) {
      const ticket = prepared; prepared = undefined;
      if (typeof ticket === "object" && ticket !== null && Reflect.get(ticket, "expiresAt") > Date.now() + 1000) return ticket;
    }
    if (tokenAccess) return tokenAccess.acquire(config.path ?? "/__dancingai/connection-ticket", documentId, request.signal, config.deadlineMs);
    showNotice();
    try { return await bounded(async (signal) => {
      const response = await fetch(config.path ?? "/__dancingai/connection-ticket", {
        method: "POST",
        mode: "same-origin",
        credentials: "same-origin",
        redirect: "error",
        cache: "no-store",
        headers: { "Content-Type": "application/json", "X-DancingAI-Document": documentId },
        body: "{}",
        signal,
      });
      if (
        !response.ok ||
        response.headers.get("content-type") !== "application/json" ||
        !response.body
      )
        throw failure();
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      try {
        while (!signal.aborted) {
          const { value, done } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > 8192) throw failure();
          chunks.push(value);
        }
        if (signal.aborted) throw failure();
        const bytes = new Uint8Array(size);
        let offset = 0;
        for (const chunk of chunks) {
          bytes.set(chunk, offset);
          offset += chunk.byteLength;
        }
        return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
      } finally {
        void reader.cancel().catch(() => undefined);
      }
    }, request.signal); }
    finally { removeNotice(); }
  }

  return {
    options: { binding, allowLanHttp: config.allowLanHttp === true, acquireTicket },
    async prepare() { if (tokenAccess) prepared = await acquireTicket({binding, signal: lifetime.signal}); },
    dispose,
    waitForReady: <T>(promise: Promise<T>) =>
      bounded(() => promise, undefined, config.deadlineMs * 2),
  };
}
