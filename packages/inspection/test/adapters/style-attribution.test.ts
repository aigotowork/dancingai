import type { ComponentIndexRecord } from "@dancingai/inspection-contracts/values";
import { describe, expect, it } from "vitest";
import {
  AdapterRegistry,
  type CopiedStyleAttributionContext,
  cssModulesAdapterRegistration,
  type StyleAdapter,
  type StyleAdapterAttribution,
  tailwindAdapterRegistration,
} from "../../src/adapters/index.js";

const component: ComponentIndexRecord = {
  id: "component-button-1",
  useSiteId: "use-site-button",
  displayName: "Button",
  childrenIds: [],
  flags: {},
  lastSeenAt: 1,
};

function context(
  adapterEpoch: number,
  overrides: Partial<CopiedStyleAttributionContext> = {},
): CopiedStyleAttributionContext {
  return {
    component,
    useSiteId: component.useSiteId,
    computedStyle: { color: "rgb(255, 0, 0)" },
    runtimeSources: [
      {
        id: "runtime:inline:1",
        type: "inline",
        declarations: { color: "rgb(255, 0, 0)" },
      },
    ],
    sourceHints: [
      {
        id: "hint:tailwind:text-red-500",
        useSiteId: component.useSiteId,
        kind: "tailwind",
        className: "text-red-500",
        declarations: { color: "rgb(239, 68, 68)" },
        source: { file: "Button.tsx", line: 8, column: 4 },
      },
    ],
    stamp: {
      sessionEpoch: 3,
      componentId: component.id,
      indexGeneration: 5,
      mountedRevision: 7,
      visualRevision: 11,
      hintGeneration: 13,
      adapterEpoch,
    },
    maxSources: 8,
    ...overrides,
  };
}

function styleAdapter(
  id: string,
  resolveStyleAttribution?: (
    input: CopiedStyleAttributionContext,
  ) => StyleAdapterAttribution | PromiseLike<StyleAdapterAttribution>,
): StyleAdapter {
  return {
    id,
    name: id,
    kind: "style",
    version: "1.0.0",
    detect: () => true,
    resolveStyleSources: () => [],
    ...(resolveStyleAttribution === undefined ? {} : { resolveStyleAttribution }),
  };
}

describe("copied style attribution", () => {
  it("publishes compatible exact-input claims with version and epoch evidence", async () => {
    const registry = new AdapterRegistry();
    registry.register(tailwindAdapterRegistration());
    registry.register(cssModulesAdapterRegistration());
    const input = context(registry.adapterEpoch, {
      libraryVersions: { tailwindcss: "3.4.10", "css-loader": "6.11.0" },
      sourceHints: [
        {
          id: "hint:tailwind:text-red-500",
          useSiteId: component.useSiteId,
          kind: "tailwind",
          className: "text-red-500",
          declarations: { color: "rgb(239, 68, 68)" },
        },
        {
          id: "hint:css-module:button",
          useSiteId: component.useSiteId,
          kind: "css-module",
          className: "button_hash",
          moduleName: "Button.module.css",
        },
      ],
    });

    const outcomes = await registry.resolveStyleAttributions(input);

    expect(outcomes).toHaveLength(2);
    expect(outcomes[0]).toMatchObject({
      status: "succeeded",
      adapterId: "ecosystem.tailwind",
      adapterVersion: "1.0.0",
      adapterEpoch: 2,
      compatibility: [{ detectedVersion: "3.4.10", status: "supported" }],
      inputs: {
        componentId: component.id,
        useSiteId: component.useSiteId,
        sourceHintIds: ["hint:tailwind:text-red-500", "hint:css-module:button"],
      },
      attribution: {
        claims: [
          {
            id: "hint:tailwind:text-red-500",
            inputIds: ["hint:tailwind:text-red-500"],
            source: { type: "tailwind", className: "text-red-500" },
          },
        ],
      },
    });
    expect(outcomes[1]).toMatchObject({
      status: "succeeded",
      adapterId: "ecosystem.css-modules",
      adapterVersion: "1.0.0",
      attribution: {
        claims: [
          {
            id: "hint:css-module:button",
            inputIds: ["hint:css-module:button"],
            source: { type: "css-module", className: "button_hash" },
          },
        ],
      },
    });
  });

  it("reports known unsupported versions without loading and keeps a compatible sibling", async () => {
    const registry = new AdapterRegistry();
    let incompatibleLoads = 0;
    const incompatible = styleAdapter("incompatible", () => ({
      claims: [],
      limitations: [],
      truncated: false,
    }));
    registry.register({
      manifest: {
        ...incompatible,
        compatibility: [{ packageName: "style-lib", versionRange: ">=4 <6", required: true }],
      },
      load: () => {
        incompatibleLoads += 1;
        return incompatible;
      },
    });
    registry.register({
      manifest: {
        id: "unversioned",
        name: "unversioned",
        kind: "style",
      },
      load: () => styleAdapter("unversioned"),
    });
    const legacy: StyleAdapter = {
      ...styleAdapter("legacy"),
      limitations: Array.from({ length: 17 }, (_, index) => `limitation-${index}`),
    };
    registry.register({ manifest: legacy, load: () => legacy });
    const healthy = styleAdapter("healthy", () => ({
      claims: [
        {
          id: "healthy-claim",
          inputIds: ["hint:tailwind:text-red-500"],
          source: { type: "library", declarations: { color: "red" } },
        },
      ],
      limitations: [],
      truncated: false,
    }));
    registry.register({ manifest: healthy, load: () => healthy });

    const outcomes = await registry.resolveStyleAttributions(
      context(registry.adapterEpoch, { libraryVersions: { "style-lib": "3.9.0" } }),
    );

    expect(outcomes[0]).toMatchObject({
      status: "unsupported",
      reason: "version-unsupported",
    });
    expect(incompatibleLoads).toBe(0);
    expect(outcomes[1]).toMatchObject({
      status: "unsupported",
      reason: "adapter-version-unavailable",
    });
    expect(outcomes[2]).toMatchObject({
      status: "unsupported",
      reason: "copied-attribution-unavailable",
      truncated: true,
    });
    expect(outcomes[2]?.status === "unsupported" && outcomes[2].limitations).toHaveLength(16);
    expect(outcomes[3]).toMatchObject({ status: "succeeded", adapterId: "healthy" });
  });

  it("isolates timeout, throw, and malformed results while publishing a healthy sibling", async () => {
    const registry = new AdapterRegistry({ timeouts: { executeMs: 5 } });
    const never = new Promise<StyleAdapterAttribution>(() => undefined);
    const fixtures = [
      styleAdapter("timeout", () => never),
      styleAdapter("throw", () => {
        throw new Error("adapter exploded");
      }),
      styleAdapter(
        "malformed",
        () =>
          ({
            claims: [
              {
                id: "unproven",
                inputIds: ["runtime:inline:1"],
                source: { type: "library" },
              },
            ],
            limitations: [],
            truncated: false,
          }) as StyleAdapterAttribution,
      ),
      styleAdapter("healthy", () => ({
        claims: [
          {
            id: "healthy-claim",
            inputIds: ["hint:tailwind:text-red-500"],
            source: { type: "library", declarations: { color: "red" } },
          },
        ],
        limitations: [],
        truncated: false,
      })),
    ];
    for (const adapter of fixtures) registry.register({ manifest: adapter, load: () => adapter });

    const outcomes = await registry.resolveStyleAttributions(context(registry.adapterEpoch));

    expect(outcomes).toHaveLength(4);
    expect(outcomes[0]).toMatchObject({
      status: "failed",
      error: { code: "ADAPTER_TIMED_OUT", stage: "execute" },
    });
    expect(outcomes[1]).toMatchObject({
      status: "failed",
      error: { code: "ADAPTER_EXECUTION_FAILED", stage: "execute" },
    });
    expect(outcomes[2]).toMatchObject({
      status: "failed",
      error: { code: "ADAPTER_INVALID_RESULT", stage: "execute" },
    });
    expect(outcomes[3]).toMatchObject({
      status: "succeeded",
      attribution: { claims: [{ inputIds: ["hint:tailwind:text-red-500"] }] },
    });
  });

  it("copies mutable inputs before async adapter work and rejects stale identity", async () => {
    let received: CopiedStyleAttributionContext | undefined;
    const adapter = styleAdapter("copy-proof", async (input) => {
      received = input;
      await Promise.resolve();
      return {
        claims: [
          {
            id: "copy-proof",
            inputIds: [input.sourceHints[0]?.id ?? "missing"],
            source: {
              type: "library",
              declarations: { color: input.computedStyle.color ?? "missing" },
            },
          },
        ],
        limitations: [],
        truncated: false,
      };
    });
    const registry = new AdapterRegistry();
    registry.register({ manifest: adapter, load: () => adapter });
    const input = context(registry.adapterEpoch);
    const pending = registry.resolveStyleAttributions(input);
    (input.computedStyle as Record<string, string>).color = "mutated";
    (input.sourceHints[0] as { id: string }).id = "mutated-hint";

    await expect(pending).resolves.toMatchObject([
      {
        status: "succeeded",
        attribution: {
          claims: [
            {
              inputIds: ["hint:tailwind:text-red-500"],
              source: { declarations: { color: "rgb(255, 0, 0)" } },
            },
          ],
        },
      },
    ]);
    expect(received).not.toBe(input);
    expect(received?.component).not.toBe(input.component);
    expect(received?.sourceHints).not.toBe(input.sourceHints);
    expect(received && "element" in received).toBe(false);

    const stale = context(registry.adapterEpoch + 1);
    await expect(registry.resolveStyleAttributions(stale)).resolves.toMatchObject([
      { status: "failed", error: { code: "ADAPTER_INVALID_CONTEXT" } },
    ]);
  });
});
