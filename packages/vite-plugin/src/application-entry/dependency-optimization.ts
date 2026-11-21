/** Prepare dependencies hidden from Vite's HTML scan by authenticated dynamic startup. */
import nodePath from "node:path";
import type { UserConfig } from "vite";
import type { DebugToolsPluginOptions } from "../plugin-options.js";
import { resolveApplicationEntry } from "./root-relative-entry.js";

const PAGE_HOST_ENTRIES = new Set(["@dancingai/inspection-page", "@dancingai/inspection-page/host"]);
const REACT_PEERS = ["react", "react-dom", "react-dom/client", "react/jsx-runtime", "react/jsx-dev-runtime"];

/** Return additions for Vite's native config merge; never evaluate the application or trusted ports. */
export function authenticatedDependencyConfiguration(config: UserConfig, options: DebugToolsPluginOptions): UserConfig | undefined {
  if (options.enabled === false || options.inject?.runtimeEntry === false || options.framework === "vinext" ||
    options.authentication?.applicationEntry === undefined) return undefined;
  const optimizer = config.optimizeDeps;
  if (optimizer?.disabled === true || optimizer?.disabled === "dev" ||
    (optimizer?.noDiscovery === true && !optimizer.include?.length)) return undefined;
  const root = nodePath.resolve(config.root ?? process.cwd());
  const entry = resolveApplicationEntry(root, "authentication.applicationEntry", options.authentication.applicationEntry);
  // An explicit entries list replaces Vite's inferred entries. Keep the existing HTML/build inputs too.
  const input = config.build?.rollupOptions?.input;
  const inferred = config.optimizeDeps?.entries !== undefined ? [] : input === undefined
    ? ["**/*.html", "!**/__tests__/**", "!**/coverage/**"]
    : (typeof input === "string" ? [input] : Array.isArray(input) ? input : Object.values(input))
      .map(path => literalGlob(nodePath.resolve(root, path)));
  const pageHost = options.reviewPageHostEntry;
  const officialPage = options.authentication.pageClient !== undefined && pageHost !== undefined && PAGE_HOST_ENTRIES.has(pageHost);
  return {
    optimizeDeps: {
      entries: [...inferred, literalGlob(entry.fileId)],
      ...(officialPage ? {include: [pageHost, ...REACT_PEERS]} : {}),
    },
    ...(officialPage ? {resolve: {dedupe: ["react", "react-dom"]}} : {}),
  };
}

function literalGlob(path: string): string {
  return path.split(nodePath.sep).join("/").replace(/([*?\[\]{}()!+@])/g, "\\$1");
}
