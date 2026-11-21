import { createInspectionPaths } from "@dancingai/inspection-contracts/protocol";
/** @aiPurpose Define mountable inspection transports and serialize owned-resource lifecycle. */
import type { IncomingMessage, RequestListener, ServerResponse } from "node:http";
import type { Duplex } from "node:stream";
import { ServerServiceError } from "./domain/service-failure.js";
import { readCanonicalRequestUrl } from "./transport/request-url.js";

/** @aiPurpose Declare path ownership independently of HTTP method validation.
 * @aiUsage Reject overlapping path claims before opening the host listener. */
export interface InspectionRoute {
  readonly path: string;
  readonly match: "exact" | "prefix";
}

/** @aiPurpose Mount existing inspection wire protocols without giving away listener ownership.
 * @aiUsage Open before dispatch. False leaves the request/socket untouched. Close blocks ingress and releases only owned resources. */
export interface InspectionTransportBinding {
  readonly httpRoutes: readonly InspectionRoute[];
  readonly websocketPaths: readonly string[];
  open(): Promise<void>;
  close(): Promise<void>;
  handleRequest(request: IncomingMessage, response: ServerResponse): boolean;
  handleUpgrade(request: IncomingMessage, socket: Duplex, head: Buffer): boolean;
}

interface BindingLifecycle {
  open(): Promise<void>;
  close(): Promise<void>;
  isOpen(): boolean;
}

/** Serializes resource acquisition/release; authenticated instances stay terminal after close/failure. */
export function createBindingLifecycle(resource: {
  open(): Promise<void>;
  close(): Promise<void>;
  restartable: boolean;
}): BindingLifecycle {
  let state: "created" | "opening" | "open" | "closing" | "closed" = "created";
  let opening: Promise<void> | undefined;
  let closing: Promise<void> | undefined;
  let released = false;

  async function release(): Promise<void> {
    if (released) return;
    released = true;
    await resource.close();
  }
  async function open(): Promise<void> {
    if (closing) await closing;
    if (state === "open") return;
    if (opening) return opening;
    if (state === "closed" && !resource.restartable) throw new ServerServiceError("unavailable");
    state = "opening";
    released = false;
    opening = (async () => {
      try {
        await resource.open();
        if (state === "opening") state = "open";
      } catch (error) {
        await release().catch(() => undefined);
        if (!closing) state = "closed";
        throw error;
      }
    })();
    try {
      await opening;
    } finally {
      opening = undefined;
    }
  }
  async function close(): Promise<void> {
    if (closing) return closing;
    if (state === "closed") return;
    state = "closing";
    closing = (async () => {
      if (opening) await opening.catch(() => undefined);
      try {
        await release();
      } finally {
        state = "closed";
      }
    })();
    try {
      await closing;
    } finally {
      closing = undefined;
    }
  }
  return { open, close, isOpen: () => state === "open" };
}

/** Private adapter composition; unknown routes are never consumed. */
export function createTransportBinding(
  lifecycle: BindingLifecycle,
  http: RequestListener,
  upgrade: (request: IncomingMessage, socket: Duplex, head: Buffer) => void,
  apiPaths: readonly string[] = [],
  basePath: string = "/",
): InspectionTransportBinding {
  const paths = createInspectionPaths(basePath);
  const httpRoutes: readonly InspectionRoute[] = Object.freeze(
    [
      { path: paths.health, match: "exact" as const },
      { path: paths.devtools, match: "exact" as const },
      { path: paths.devtoolsBase, match: "prefix" as const },
      ...apiPaths.map((path) => ({ path, match: "exact" as const })),
    ].map((route) => Object.freeze(route)),
  );
  const websocketPaths = Object.freeze([paths.runtime, paths.client]);
  function pathname(request: IncomingMessage): string | undefined {
    return readCanonicalRequestUrl(request.url)?.pathname;
  }
  return {
    httpRoutes,
    websocketPaths,
    open: lifecycle.open,
    close: lifecycle.close,
    handleRequest(request, response) {
      const path = pathname(request);
      if (
        !path ||
        !httpRoutes.some((route) =>
          route.match === "exact" ? path === route.path : path.startsWith(route.path),
        )
      )
        return false;
      if (!lifecycle.isOpen()) {
        response.writeHead(503);
        response.end();
      } else http(request, response);
      return true;
    },
    handleUpgrade(request, socket, head) {
      const path = pathname(request);
      if (!path || request.url !== path || !websocketPaths.includes(path)) return false;
      if (lifecycle.isOpen()) upgrade(request, socket, head);
      else socket.destroy();
      return true;
    },
  };
}
