/** @aiPurpose Own serial Node project registration and bounded retry for one Vite server. */
import type { IncomingMessage, ServerResponse } from "node:http";
import {
  type LocalProjectConnection,
  validateLocalProjectConnection,
  LocalProjectConnectionError,
  type LocalProjectDiagnostic,
  localProjectDiagnostic,
} from "@dancingai/inspection/client";
import type { LocalProjectDevelopmentOptions } from "./contracts.js";

export const LOCAL_PROJECT_PATH = "/@dancingai/local-project";

/** @aiPurpose Register through the caller's API adapter without blocking the development server.
 * @aiUsage Close with Vite; HTTP exposes only an acknowledged projection and accepts no path input. */
export function createLocalProjectRegistration(options: LocalProjectDevelopmentOptions) {
  let disposed = false;
  let active: AbortController | undefined;
  let pending: Promise<LocalProjectConnection> | undefined;
  let cached: LocalProjectConnection | undefined;
  let acceptedAt = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let delay = 500;
  let failure: LocalProjectDiagnostic | undefined;
  void connect().catch(() => undefined);

  return {
    middleware(request: IncomingMessage, response: ServerResponse, next: () => void): void {
      if (request.url?.split("?")[0] !== LOCAL_PROJECT_PATH) {
        next();
        return;
      }
      response.setHeader("Cache-Control", "no-store");
      const origin = request.headers.origin;
      const ownOrigin = `http${"encrypted" in request.socket && request.socket.encrypted ? "s" : ""}://${request.headers.host}`;
      if (
        request.method !== "GET" ||
        (origin !== undefined && origin !== ownOrigin) ||
        request.headers["sec-fetch-site"] === "cross-site" ||
        request.url !== LOCAL_PROJECT_PATH
      ) {
        response.writeHead(403);
        response.end();
        return;
      }
      void connect().then(
        (value) => {
          if (response.destroyed) return;
          if (disposed) {
            response.writeHead(503);
            response.end();
            return;
          }
          response.writeHead(200, { "Content-Type": "application/json" });
          response.end(JSON.stringify(value));
        },
        (error: unknown) => {
          if (response.destroyed) return;
          const diagnostic = localProjectDiagnostic(error);
          response.writeHead(["removed", "conflict"].includes(diagnostic.code) ? 409 : 503, {
            "Content-Type": "application/json",
          });
          response.end(
            JSON.stringify({
              error: diagnostic,
            }),
          );
        },
      );
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      active?.abort();
      clearTimeout(retry);
      cached = undefined;
    },
  };

  function connect(): Promise<LocalProjectConnection> {
    if (disposed) return Promise.reject(new Error("Project registration closed"));
    if (pending) return pending;
    if (cached && Date.now() - acceptedAt < 1_000) return Promise.resolve(cached);
    if (retry !== undefined) return Promise.reject(new LocalProjectConnectionError(failure?.code));
    clearTimeout(retry);
    retry = undefined;
    const attempt = new AbortController();
    active = attempt;
    const timeout = setTimeout(() => attempt.abort(), 5_000);
    pending = new Promise<LocalProjectConnection>((resolve, reject) => {
      const abort = () => reject(new LocalProjectConnectionError("timeout"));
      attempt.signal.addEventListener("abort", abort, { once: true });
      void Promise.resolve()
        .then(() => {
          if (attempt.signal.aborted) throw new Error("Project registration cancelled");
          return options.registration.connect(attempt.signal);
        })
        .then((value) => {
          if (disposed || attempt.signal.aborted) throw new Error("Project registration closed");
          resolve(validateLocalProjectConnection(value));
        }, reject)
        .catch(reject)
        .finally(() => attempt.signal.removeEventListener("abort", abort));
    })
      .then((value) => {
        cached = value;
        acceptedAt = Date.now();
        delay = 500;
        failure = undefined;
        return value;
      })
      .catch((error: unknown) => {
        cached = undefined;
        // The API retains conflict/409 for compatibility; only the explicit reason proves removal.
        const removed =
          typeof error === "object" &&
          error !== null &&
          Reflect.get(error, "code") === "conflict" &&
          Reflect.get(error, "reason") === "removed";
        failure = localProjectDiagnostic(
          removed ? new LocalProjectConnectionError("removed") : error,
        );
        if (!disposed) {
          retry = setTimeout(() => {
            retry = undefined;
            void connect().catch(() => undefined);
          }, delay);
          delay = Math.min(delay * 2, 5_000);
        }
        throw new LocalProjectConnectionError(failure.code);
      })
      .finally(() => {
        clearTimeout(timeout);
        pending = undefined;
        if (active === attempt) active = undefined;
      });
    return pending;
  }
}
