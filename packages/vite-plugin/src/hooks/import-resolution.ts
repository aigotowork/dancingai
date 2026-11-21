import { readFile, stat } from "node:fs/promises";
import nodePath from "node:path";
import { normalizeSourceFile } from "../identity/use-site-id.js";
import type { AnalyzeHooksOptions } from "./analyze-hooks.js";

const MAX_SOURCE_BYTES = 256 * 1024;

/** Read original local source through Vite resolution, without loading/evaluating application modules. */
export function createHookImportLoader(options: {
  readonly sourceRoot: string;
  readonly resolve: (
    specifier: string,
    importer: string,
  ) => Promise<{
    readonly id: string;
    readonly external?: boolean | "absolute" | "relative";
  } | null>;
  readonly addWatchFile: (id: string) => void;
}): NonNullable<AnalyzeHooksOptions["loadImport"]> {
  return async (specifier, importer) => {
    const resolved = await options.resolve(
      specifier,
      nodePath.resolve(options.sourceRoot, importer),
    );
    if (!resolved || resolved.external || /[?#]/.test(resolved.id)) return undefined;
    const file = normalizeSourceFile(options.sourceRoot, resolved.id);
    if (
      !file ||
      !/\.[cm]?[jt]sx?$/.test(file) ||
      /(?:^|\/)(?:node_modules|dist|build|\.vite|\.vinext|\.next)(?:\/|$)/.test(file) ||
      /\.d\.[cm]?ts$/.test(file)
    )
      return undefined;
    // Watch even rejected/invalid source so a later edit can restore a complete map.
    options.addWatchFile(resolved.id);
    const details = await stat(resolved.id);
    if (!details.isFile() || details.size > MAX_SOURCE_BYTES) return undefined;
    const source = await readFile(resolved.id, "utf8");
    if (Buffer.byteLength(source) > MAX_SOURCE_BYTES) return undefined;
    return { file, source };
  };
}
