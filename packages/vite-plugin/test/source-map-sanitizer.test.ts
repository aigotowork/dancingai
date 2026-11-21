import { describe, expect, it } from "vitest";
import {
  enforceProductionSourceMapOutput,
  sanitizeBundleSourceMaps,
} from "../src/production/source-map-sanitizer.js";
import { createVitePlugin } from "../src/lifecycle/vite-plugin.js";

describe("production source-map sanitizer", () => {
  it("enables linked maps by default for DancingAI builds", () => {
    const plugin = createVitePlugin({});
    const config = plugin.config?.({}, {command: "build", mode: "production", isPreview: false});
    expect(config && "build" in config ? config.build?.sourcemap : undefined).toBe(true);
  });

  it("enforces source exclusion while preserving caller path transforms", () => {
    const output = enforceProductionSourceMapOutput(
      {
        sourcemapPathTransform(source) {
          return `prefix/${source}`;
        },
      },
      "/workspace/app",
    );
    if (Array.isArray(output)) throw new Error("Expected one Rollup output policy");
    const transform = output.sourcemapPathTransform;

    expect(output.sourcemapExcludeSources).toBe(true);
    expect(transform?.("/workspace/app/src/App.tsx", "map")).toBe("src/App.tsx");
  });

  it("removes embedded and absolute sources from chunk and asset maps", () => {
    const chunkMap: Record<string, unknown> = {
      sources: ["/workspace/app/src/App.tsx"],
      sourcesContent: ["secret"],
    };
    const bundle = {
      "entry.js": { type: "chunk", map: chunkMap },
      "entry.js.map": {
        type: "asset",
        fileName: "entry.js.map",
        source: JSON.stringify({
          sources: ["/outside/secret.ts"],
          sourcesContent: ["secret"],
        }),
      },
    };

    sanitizeBundleSourceMaps(bundle, "/workspace/app");

    expect(chunkMap).toEqual({ sources: ["src/App.tsx"] });
    expect(JSON.parse(String(bundle["entry.js.map"].source))).toEqual({
      sources: ["external/secret.ts"],
    });
  });
});
