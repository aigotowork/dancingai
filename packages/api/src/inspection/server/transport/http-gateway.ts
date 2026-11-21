import { createInspectionPaths } from "@dancingai/inspection-contracts/protocol";
import { existsSync, readFileSync, statSync } from "node:fs";
import type { RequestListener, ServerResponse } from "node:http";
import { extname, isAbsolute, relative, resolve } from "node:path";
import { readCanonicalRequestUrl } from "./request-url.js";

export interface HttpGatewayOptions {
  readonly basePath?: string;
  readonly devtoolsAssetsDir?: string;
  readonly sessionCount: () => number;
}

const DEVTOOLS_SHELL = `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>DancingAI DevTools</title></head>
  <body><main id="dancingai-devtools">DancingAI DevTools</main></body>
</html>`;

const CONTENT_TYPES: Readonly<Record<string, string>> = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

/** Creates the stateless HTTP policy used by the DebugServer-owned listener. */
export function createHttpRequestHandler(options: HttpGatewayOptions): RequestListener {
  const paths = createInspectionPaths(options.basePath);
  const assetsDir = readAssetsDir(options.devtoolsAssetsDir);

  return (request, response) => {
    const requestUrl = readCanonicalRequestUrl(request.url);
    const pathname = requestUrl?.pathname;
    if (request.method === "GET" && pathname === paths.devtools) {
      redirectDevtoolsEntry(paths.devtoolsBase, requestUrl?.search ?? "", response);
      return;
    }
    if (request.method === "GET" && (pathname === paths.devtools || pathname?.startsWith(paths.devtoolsBase) === true)) {
      serveDevtoolsAsset(pathname?.slice(paths.devtoolsBase.length), response, assetsDir);
      return;
    }
    if (request.method === "GET" && pathname === paths.health) {
      writeJson(response, 200, { ok: true, sessions: options.sessionCount() });
      return;
    }
    writeJson(response, 404, { error: "Not found" });
  };
}

function redirectDevtoolsEntry(base: string, search: string, response: ServerResponse): void {
  response.writeHead(308, {
    location: `${base}${search}`,
    "cache-control": "no-cache",
  });
  response.end();
}

function writeJson(response: ServerResponse, statusCode: number, body: unknown): void {
  response.writeHead(statusCode, { "content-type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(body));
}

function serveDevtoolsAsset(
  assetSuffix: string | undefined,
  response: ServerResponse,
  assetsDir: string | undefined,
): void {
  const assetPath = assetSuffix === "" ? "index.html" : assetSuffix;
  if (!assetPath) {
    writeText(response, 404, "Not found", "text/plain; charset=utf-8");
    return;
  }

  if (assetsDir) {
    let decodedPath: string;
    try {
      decodedPath = decodeURIComponent(assetPath);
    } catch {
      writeText(response, 400, "Invalid asset path", "text/plain; charset=utf-8");
      return;
    }
    const candidate = resolve(assetsDir, decodedPath);
    const relativePath = relative(assetsDir, candidate);
    if (relativePath.startsWith("..") || isAbsolute(relativePath) || decodedPath.includes("\0")) {
      writeText(response, 400, "Invalid asset path", "text/plain; charset=utf-8");
      return;
    }
    if (existsSync(candidate)) {
      try {
        if (!statSync(candidate).isFile()) {
          writeText(response, 404, "Not found", "text/plain; charset=utf-8");
          return;
        }
        response.writeHead(200, {
          "content-type": contentType(candidate),
          "cache-control": "no-cache",
        });
        response.end(readFileSync(candidate));
        return;
      } catch {
        writeText(response, 500, "Unable to read DevTools asset", "text/plain; charset=utf-8");
        return;
      }
    }
    if (assetPath !== "index.html") {
      writeText(response, 404, "Not found", "text/plain; charset=utf-8");
      return;
    }
  }

  if (assetPath !== "index.html") {
    writeText(response, 404, "Not found", "text/plain; charset=utf-8");
    return;
  }
  response.writeHead(200, {
    "content-type": "text/html; charset=utf-8",
    "cache-control": "no-cache",
  });
  response.end(DEVTOOLS_SHELL);
}

function writeText(
  response: ServerResponse,
  statusCode: number,
  body: string,
  contentType: string,
): void {
  response.writeHead(statusCode, { "content-type": contentType });
  response.end(body);
}

function contentType(filePath: string): string {
  return CONTENT_TYPES[extname(filePath).toLowerCase()] ?? "application/octet-stream";
}

function readAssetsDir(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  if (!value.trim()) throw new Error("devtoolsAssetsDir must be a non-empty string");
  return resolve(value);
}
