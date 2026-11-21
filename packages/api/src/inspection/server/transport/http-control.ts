import type { IncomingMessage, RequestListener, ServerResponse } from "node:http";
import {
  createSaasError,
  isSaasError,
  type RpcResponse,
  createInspectionPaths,
  type SaasProfile,
  saasErrorHttpStatus,
  validateSaasHttpRequest,
} from "@dancingai/inspection-contracts/protocol";
import type { ServerServiceFoundation, ServiceContext } from "../application/contracts.js";
import { ServerServiceError } from "../domain/service-failure.js";
import type { AssetCapture } from "./asset-rpc.js";
import type { AuthenticatedTransportLimits } from "./contracts.js";
import { dispatchServiceRpc, failure, serviceError } from "./service-rpc.js";

export interface HttpControlOptions {
  basePath?: string;
  projectId?: string;
  capture?: AssetCapture;
  service: ServerServiceFoundation;
  profile: SaasProfile;
  limits: AuthenticatedTransportLimits;
  fallback: RequestListener;
}

/** Exact Protocol HTTP inventory; request lifecycle and bearer verification stay at this boundary. */
export function createHttpControl(
  options: HttpControlOptions,
): RequestListener & { close(): Promise<void> } {
  const paths = createInspectionPaths(options.basePath);
  let active = 0;
  const pending = new Set<Promise<void>>();
  const controllers = new Set<AbortController>();
  const handler: RequestListener = (request, response) => {
    const path = request.url ?? "";
    if (request.method === "GET" && path === paths.health) {
      response.writeHead(200, { "content-type": "application/json" });
      response.end('{"ok":true}');
      return;
    }
    if (!Object.hasOwn(paths.httpRoutes, path)) {
      if (path.startsWith(paths.apiBase))
        write(response, failure("invalid", createSaasError("missing")), 404);
      else options.fallback(request, response);
      return;
    }
    if (request.method !== "POST") {
      response.setHeader("allow", "POST");
      write(response, failure("invalid", createSaasError("invalid")), 405);
      return;
    }
    if (active >= options.limits.maxPendingRequests) {
      write(response, failure("invalid", createSaasError("quota")), 429);
      return;
    }
    active++;
    const work = dispatch(request, response).finally(() => {
      active--;
      pending.delete(work);
    });
    pending.add(work);
  };
  return Object.assign(handler, {
    async close() {
      for (const controller of controllers) controller.abort();
      await Promise.allSettled(pending);
    },
  });

  async function dispatch(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const abort = new AbortController();
    controllers.add(abort);
    const cancel = () => {
      if (!response.writableEnded) abort.abort();
    };
    response.once("close", cancel);
    let id = "invalid";
    const unavailable = () => write(response, failure(id, createSaasError("unavailable")), 503);
    abort.signal.addEventListener("abort", unavailable, { once: true });
    const timer = setTimeout(() => {
      abort.abort();
      write(response, failure(id, createSaasError("unavailable")), 503);
    }, options.limits.requestTimeoutMs);
    try {
      if (!/^application\/json(?:\s*;|$)/i.test(request.headers["content-type"] ?? ""))
        throw new ServerServiceError("invalid-input");
      const value: unknown = JSON.parse(
        await readBody(request, options.limits.maxPayloadBytes, abort.signal),
      );
      if (
        value &&
        typeof value === "object" &&
        "id" in value &&
        typeof value.id === "string" &&
        value.id.length > 0 &&
        value.id.length <= 256
      )
        id = value.id;
      const checked = validateSaasHttpRequest(value, request.method ?? "", request.url ?? "", paths.basePath);
      if (!checked.ok) throw new ServerServiceError("invalid-input");
      const rpc = checked.request;
      if (
        rpc.method === "server.issue_connection_ticket" &&
        rpc.params.profile !== options.profile
      ) {
        write(response, failure(id, createSaasError("profile")), 400);
        return;
      }
      const secret = bearer(request);
      const requestOptions = { requestId: id, signal: abort.signal };
      let context: ServiceContext;
      if (options.projectId !== undefined) {
        context = await options.service.authenticate(secret, requestOptions);
        if (context.projectId !== options.projectId || 'projectId' in rpc.params && rpc.params.projectId !== options.projectId) throw new ServerServiceError('forbidden');
      } else try {
        context = options.service.authenticateOperator(secret, requestOptions);
      } catch {
        context = await options.service.authenticate(secret, requestOptions);
      }
      if (context.projectId === undefined && "projectId" in rpc.params)
        context = await options.service.forProject(context, rpc.params.projectId);
      const result = await dispatchServiceRpc(options.service, context, rpc, options.capture);
      await options.service.auth.check(context);
      if (!abort.signal.aborted) write(response, result, 200);
    } catch (error) {
      const safe = isSaasError(error)
        ? error
        : error instanceof SyntaxError
          ? createSaasError("invalid")
          : serviceError(error);
      if (!abort.signal.aborted)
        write(response, failure(id, safe), saasErrorHttpStatus(safe) ?? 503);
    } finally {
      clearTimeout(timer);
      response.off("close", cancel);
      abort.signal.removeEventListener("abort", unavailable);
      controllers.delete(abort);
    }
  }
}

function bearer(request: IncomingMessage): string {
  // Reject duplicates as well as URL/body credentials; only this header grants HTTP authority.
  const count = request.rawHeaders.filter(
    (_, index) => index % 2 === 0 && request.rawHeaders[index]?.toLowerCase() === "authorization",
  ).length;
  const match = /^Bearer ([!-~]{1,4096})$/.exec(request.headers.authorization ?? "");
  if (count !== 1 || !match?.[1]) throw new ServerServiceError("unauthenticated");
  return match[1];
}
function readBody(request: IncomingMessage, maximum: number, signal: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    const cleanup = () => {
      request.off("data", data);
      request.off("end", end);
      request.off("error", error);
      request.off("aborted", aborted);
      signal.removeEventListener("abort", aborted);
    };
    const error = (reason: unknown) => {
      cleanup();
      request.resume();
      reject(reason);
    };
    const aborted = () => error(new ServerServiceError("cancelled"));
    const data = (chunk: Buffer) => {
      size += chunk.length;
      if (size > maximum) {
        error(createSaasError("size"));
        return;
      }
      chunks.push(chunk);
    };
    const end = () => {
      cleanup();
      resolve(Buffer.concat(chunks).toString("utf8"));
    };
    if (signal.aborted) {
      aborted();
      return;
    }
    request.on("data", data);
    request.once("end", end);
    request.once("error", error);
    request.once("aborted", aborted);
    signal.addEventListener("abort", aborted, { once: true });
  });
}
function write(response: ServerResponse, value: RpcResponse<unknown>, status: number): void {
  if (response.destroyed || response.writableEnded) return;
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  response.end(JSON.stringify(value));
}

