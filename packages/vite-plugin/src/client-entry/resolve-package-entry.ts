import { readFileSync } from "node:fs";
import { findPackageJSON } from "node:module";
import nodePath from "node:path";
import { fileURLToPath } from "node:url";

export type GeneratedEntryPackageName = "@dancingai/inspection/client";

export function isGeneratedEntryPackageName(value: string): value is GeneratedEntryPackageName {
  return value === "@dancingai/inspection/client";
}

/** Resolves a generated-entry package root from the installed ESM Vite plugin. */
export function resolveGeneratedEntryPackage(packageName: GeneratedEntryPackageName): string {
  try {
    return fileURLToPath(import.meta.resolve(packageName));
  } catch {
    return resolveImportConditionFromInstalledPackage(packageName);
  }
}

function resolveImportConditionFromInstalledPackage(
  packageName: GeneratedEntryPackageName,
): string {
  const packageJsonPath = findPackageJSON(packageName, import.meta.url);
  if (packageJsonPath === undefined) throw cannotResolvePackage(packageName);

  const manifest = JSON.parse(readFileSync(packageJsonPath, "utf8")) as {
    exports?: { "./client"?: { import?: unknown } };
  };
  const importEntry = manifest.exports?.["./client"]?.import;
  if (typeof importEntry !== "string") throw cannotResolvePackage(packageName);
  return nodePath.resolve(nodePath.dirname(packageJsonPath), importEntry);
}

function cannotResolvePackage(packageName: GeneratedEntryPackageName): Error {
  return new Error(
    `Cannot resolve ${packageName} from the Vite plugin installation; install the plugin workspace dependencies`,
  );
}
