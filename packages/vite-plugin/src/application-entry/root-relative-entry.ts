import { existsSync, statSync } from "node:fs";
import nodePath from "node:path";

export interface ResolvedApplicationEntry {
  readonly fileId: string;
  readonly importSpecifier: string;
}

export function validateApplicationEntryOption(optionName: string, value: unknown): void {
  if (value === undefined) return;
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.trim() !== value ||
    value.includes("\0") ||
    value.includes("?") ||
    value.includes("#") ||
    /^[A-Za-z]:[\\/]/.test(value)
  ) {
    throw new TypeError(
      `${optionName} must be a non-empty Vite-root-relative module path without a query or hash`,
    );
  }
}

export function resolveApplicationEntry(
  root: string,
  optionName: string,
  value: string,
): ResolvedApplicationEntry {
  validateApplicationEntryOption(optionName, value);
  const rootPath = nodePath.resolve(root);
  const rootRelative = value.replace(/^[\\/]+/, "");
  if (rootRelative.length === 0) {
    throw new TypeError(`${optionName} must resolve to an application module`);
  }
  const fileId = nodePath.resolve(rootPath, rootRelative);
  const relative = nodePath.relative(rootPath, fileId);
  if (
    relative.length === 0 ||
    relative === ".." ||
    relative.startsWith(`..${nodePath.sep}`) ||
    nodePath.isAbsolute(relative)
  ) {
    throw new TypeError(`${optionName} must stay within the Vite root`);
  }
  if (!existsSync(fileId) || !statSync(fileId).isFile()) {
    throw new Error(`${optionName} module was not found: ${value}`);
  }
  return {
    fileId,
    importSpecifier: `/${relative.split(nodePath.sep).join("/")}`,
  };
}

export function isApplicationEntryModule(
  entry: ResolvedApplicationEntry | undefined,
  id: string,
): boolean {
  if (entry === undefined) return false;
  const cleanId = id.split("?")[0]?.split("#")[0];
  return cleanId !== undefined && nodePath.resolve(cleanId) === entry.fileId;
}
