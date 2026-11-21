import { createHash } from "node:crypto";
import nodePath from "node:path";

export interface NormalizedSourceLocation {
  readonly file: string;
  readonly line: number;
  readonly column: number;
}

/** Development-only DOM-facing alias for the component use-site marker. */
export const DANCINGAI_USE_SITE_MARKER = "data-dancingai-use-site-id" as const;

export function normalizeSourceFile(root: string, id: string): string | undefined {
  const rawId = id.replace(/\\/g, "/");
  const cleanId = rawId.split("?")[0]?.split("#")[0];
  if (
    !cleanId ||
    /%[\da-f]{2}/i.test(cleanId) ||
    cleanId.startsWith("\0") ||
    cleanId.startsWith("/@") ||
    cleanId.includes("/@id/")
  ) {
    return undefined;
  }
  const normalizedRoot = root.replace(/\\/g, "/").replace(/\/$/, "");
  if (cleanId === normalizedRoot || cleanId.startsWith(`${normalizedRoot}/`)) {
    const relative = cleanId.slice(normalizedRoot.length + 1);
    return normalizeRelativeFile(relative);
  }
  if (/^(?:[A-Za-z]:\/|\/)/.test(cleanId)) return undefined;
  const absoluteRoot = nodePath.resolve(normalizedRoot);
  if (
    nodePath.isAbsolute(cleanId) &&
    !nodePath.resolve(cleanId).startsWith(`${absoluteRoot}${nodePath.sep}`)
  )
    return undefined;
  const absoluteFile = nodePath.resolve(absoluteRoot, cleanId);
  const relative = nodePath.relative(absoluteRoot, absoluteFile).replace(/\\/g, "/");
  if (!relative || relative === ".." || relative.startsWith("../") || relative.includes("/../")) {
    return undefined;
  }
  return normalizeRelativeFile(relative);
}

function normalizeRelativeFile(value: string): string | undefined {
  const normalized = value.replace(/\\/g, "/").replace(/^\.\//, "");
  if (!normalized || normalized.split("/").some((segment) => segment === "..")) return undefined;
  return normalized;
}

export function createUseSiteId(
  file: string,
  line: number,
  column: number,
  jsxName: string,
): string {
  const input = `dancingai-use-site-v1\0${file}\0${line}:${column}\0${jsxName}`;
  const digest = createHash("sha256").update(input, "utf8").digest("hex").slice(0, 32);
  return `dus_${digest}`;
}

export function createModuleRevision(moduleId: string, definitions: readonly unknown[]): string {
  const input = JSON.stringify({ moduleId, definitions });
  return createHash("sha256").update(input, "utf8").digest("hex").slice(0, 32);
}
