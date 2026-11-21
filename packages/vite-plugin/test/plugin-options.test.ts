import { describe, expect, it } from "vitest";
import { validateDebugToolsPluginOptions } from "../src/plugin-options.js";

describe("DebugToolsPluginOptions", () => {
  it("permits an explicitly selected page host with Node local project registration", () => {
    const registration = {readProject: async () => ({projectId: "p", appName: "App"}), connect: async () => ({projectId: "p", appName: "App", runtimeUrl: "ws://localhost:123/projects/p/i/runtime"})};
    expect(() => validateDebugToolsPluginOptions({localProject: {registration}, reviewPageHostEntry: "@dancingai/inspection-page"}, "serve")).not.toThrow();
    expect(() => validateDebugToolsPluginOptions({localProject: {registration}, inject: {runtimeEntry: false}}, "serve")).toThrow(/generated Runtime entry/);
  });
  it("accepts independent development and production defaults", () => {
    expect(() => validateDebugToolsPluginOptions({}, "serve")).not.toThrow();
    expect(() => validateDebugToolsPluginOptions({}, "build")).not.toThrow();
  });

  it("rejects invalid cross-field and production combinations", () => {
    expect(() => validateDebugToolsPluginOptions({ inject: { debugId: false } }, "serve")).toThrow(
      "inject.debugMeta requires inject.debugId",
    );
    expect(() =>
      validateDebugToolsPluginOptions({ production: { removeDebugProps: false } }, "build"),
    ).toThrow("Production debug removal cannot be disabled");
    expect(() =>
      validateDebugToolsPluginOptions(
        { components: { injectThirdPartyComponents: true } },
        "serve",
      ),
    ).toThrow("components.injectThirdPartyComponents is not supported in Phase 2");
  });

  it("validates explicit local project binding without changing authenticated authority", () => {
    expect(() => validateDebugToolsPluginOptions({ projectId: "project" }, "serve")).not.toThrow();
    for (const projectId of ["", " project", "nul\0id", "p".repeat(257)])
      expect(() => validateDebugToolsPluginOptions({ projectId }, "serve")).toThrow(/projectId/);
    expect(() =>
      validateDebugToolsPluginOptions(
        { projectId: "project", authentication: {} as never },
        "serve",
      ),
    ).toThrow(/local-only/);
  });

  it("validates application-authored development entry paths", () => {
    expect(() =>
      validateDebugToolsPluginOptions(
        {
          adapterContextEntry: "/src/dancingai-adapter-context.ts",
          screenshotProviderEntry: "/src/dancingai-screenshot-provider.ts",
        },
        "serve",
      ),
    ).not.toThrow();
    expect(() =>
      validateDebugToolsPluginOptions({ screenshotProviderEntry: "src/provider.ts?raw" }, "serve"),
    ).toThrow(
      "screenshotProviderEntry must be a non-empty Vite-root-relative module path without a query or hash",
    );
  });
});
