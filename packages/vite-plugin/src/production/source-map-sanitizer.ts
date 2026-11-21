export interface SourceMapOutputOptions {
  readonly sourcemapExcludeSources?: boolean;
  readonly sourcemapPathTransform?: (source: string, mapPath: string) => string;
  readonly [key: string]: unknown;
}

/** Applies the package's fail-closed production source-map output policy. */
export function enforceProductionSourceMapOutput(
  output: SourceMapOutputOptions | SourceMapOutputOptions[] | undefined,
  projectRoot: string,
): SourceMapOutputOptions | SourceMapOutputOptions[] {
  const enforceOutput = (entry: SourceMapOutputOptions = {}): SourceMapOutputOptions => ({
    ...entry,
    sourcemapExcludeSources: true,
    sourcemapPathTransform(source, mapPath) {
      const transformed =
        typeof entry.sourcemapPathTransform === "function"
          ? entry.sourcemapPathTransform(source, mapPath)
          : source;
      return sanitizeSourcePath(transformed, projectRoot);
    },
  });
  return Array.isArray(output) ? output.map(enforceOutput) : enforceOutput(output);
}

/** Sanitizes chunk and asset source maps after Vite has generated a build bundle. */
export function sanitizeBundleSourceMaps(bundle: unknown, projectRoot: string): void {
  if (typeof bundle !== "object" || bundle === null) return;
  for (const value of Object.values(bundle)) {
    if (!isBundleOutput(value)) continue;
    if (value.type === "chunk" && value.map !== undefined && value.map !== null) {
      sanitizeSourceMap(value.map, projectRoot);
    }
    if (value.type !== "asset" || value.fileName === undefined || !value.fileName.endsWith(".map"))
      continue;
    const source = decodeAssetSource(value);
    if (source === undefined) continue;
    try {
      const map = JSON.parse(source) as Record<string, unknown>;
      sanitizeSourceMap(map, projectRoot);
      value.source = JSON.stringify(map);
    } catch {
      // Ignore non-JSON assets; only source-map assets are targeted by extension.
    }
  }
}

interface BundleOutput {
  readonly type: "asset" | "chunk";
  readonly fileName?: string;
  readonly map?: Record<string, unknown> | null;
  source?: string | Uint8Array;
}

function sanitizeSourcePath(source: string, projectRoot: string): string {
  const normalized = source.replace(/\\/g, "/");
  const normalizedRoot = projectRoot.replace(/\\/g, "/").replace(/\/$/, "");
  const rootIndex = normalized.indexOf(normalizedRoot);
  if (rootIndex >= 0) {
    const relative = normalized.slice(rootIndex + normalizedRoot.length).replace(/^\/+/, "");
    return relative || "source";
  }
  if (/^(?:[A-Za-z]:\/|\/)/.test(normalized)) {
    return `external/${nodePath.posix.basename(normalized) || "source"}`;
  }
  return normalized.replace(/^(?:\.\.\/)+/, "");
}

function sanitizeSourceMap(map: Record<string, unknown>, projectRoot: string): void {
  delete map.sourcesContent;
  if (Array.isArray(map.sources)) {
    map.sources = map.sources.map((source) =>
      typeof source === "string" ? sanitizeSourcePath(source, projectRoot) : source,
    );
  }
}

function decodeAssetSource(output: BundleOutput): string | undefined {
  if (output.source === undefined) return undefined;
  if (typeof output.source === "string") return output.source;
  if (output.source instanceof Uint8Array) return new TextDecoder().decode(output.source);
  return undefined;
}

function isBundleOutput(value: unknown): value is BundleOutput {
  return (
    typeof value === "object" &&
    value !== null &&
    "type" in value &&
    (value.type === "asset" || value.type === "chunk")
  );
}

import nodePath from "node:path";
