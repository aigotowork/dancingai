import { describe, expect, it } from "vitest";
import {
  createClientEntrySource,
  createE2eInstallationOracleSource,
  VIRTUAL_CLIENT_ENTRY_ID,
} from "../src/client-entry/generated-source.js";
import * as packageRoot from "../src/index.js";

describe("generated Client entry", () => {
  it("keeps root exports limited to the supported runtime surface", () => {
    expect(Object.keys(packageRoot).sort()).toEqual([
      "VIRTUAL_DEFINITIONS_ID",
      "VIRTUAL_STYLE_HINTS_ID",
      "approveRemoteDevelopmentDocument",
      "createRemoteDevelopmentHost",
      "createServerTicketIssuer",
      "createTrustedClientBroker",
      "createTrustedExtensionBroker",
      "debugToolsPlugin",
      "readRemoteDevelopmentConfiguration",
      "requestRemoteDevelopmentApproval",
    ]);
  });

  it("installs once and composes the package-root page control without Vite query policy", () => {
    const source = createClientEntrySource({
      reviewPageHostEntry: "@dancingai/inspection-page",
      hookSourceMaps: true,
      styleHints: true,
      e2eInstallationOracle: false,
    });

    expect(source.match(/installDebugTools\(/g)).toHaveLength(1);
    expect(source.match(/isClientReviewPageHostActivation\(/g)).toHaveLength(1);
    expect(source.match(/mountReviewPageHost\(/g)).toHaveLength(1);
    expect(source.match(/@harness\/inspection-page/g)).toHaveLength(2);
    expect(source).not.toContain('from "@dancingai/inspection-page"');
    expect(source).toContain('import("@dancingai/inspection-page")');
    expect(source).toContain("definitionSource");
    expect(source).toContain(
      "__dancingaiReviewPageHostLease = __dancingaiInstallation.openReviewPageHost",
    );
    expect(source).toContain("mountReviewPageHost(bridge");
    expect(source).toContain("closeHost: () => __dancingaiReviewPageHostLease?.close()");
    expect(source).toContain("globalThis.location.search");
    expect(source).toContain(
      "if (isClientReviewPageHostActivation(__dancingaiReviewPageHostSearch))",
    );
    expect(source).toContain("search: __dancingaiReviewPageHostSearch");
    expect(source).not.toContain("dai-p");
    expect(source).not.toContain("serverUrl:");
    expect(source).not.toContain("dancingAiE2eInstallationOracle");
    expect(source.indexOf("installDebugTools(")).toBeLessThan(
      source.indexOf("isClientReviewPageHostActivation("),
    );
    expect(source.indexOf("isClientReviewPageHostActivation(")).toBeLessThan(
      source.indexOf('import("@dancingai/inspection-page")'),
    );
    expect(source.indexOf("import.meta.hot.prune")).toBeLessThan(
      source.indexOf('await import("@dancingai/inspection-page")'),
    );
    expect(source.indexOf("__dancingaiEntryDisposed = true")).toBeLessThan(
      source.indexOf("__dancingaiInstallation.dispose()"),
    );
  });

  it("passes the same configured Runtime Server URL to Client and the page control", () => {
    const source = createClientEntrySource({
      reviewPageHostEntry: "@dancingai/inspection-page",
      serverUrl: "wss://debug.example.test/runtime",
      hookSourceMaps: false,
      styleHints: false,
      e2eInstallationOracle: false,
    });

    expect(source.match(/serverUrl: "wss:\/\/debug\.example\.test\/runtime"/g)).toHaveLength(2);
  });

  it("omits the unsupported anonymous page Control from authenticated entries", () => {
    const source = createClientEntrySource({
      reviewPageHostEntry: "@dancingai/inspection-page",
      hookSourceMaps: false,
      styleHints: false,
      e2eInstallationOracle: false,
      authentication: {
        binding: {
          role: "runtime",
          profile: "durable-v1",
          projectId: "project",
          reviewSessionId: "review",
          origin: "http://127.0.0.1:43923",
        },
        applicationEntry: "/src/main.tsx",
        deadlineMs: 1000,
      },
    });
    expect(source).not.toContain("@dancingai/inspection-page");
    expect(source).not.toContain("openReviewPageHost");
    expect(source).not.toContain("isClientReviewPageHostActivation");
    expect(source).toContain("waitForReady(__dancingaiInstallation.ready)");
    expect(source).toContain('waitForReady(import("/src/main.tsx"))');
    expect(source).toContain("applicationReady: __dancingaiApplicationReady");
    expect(source.indexOf("__dancingaiResolveApplicationReady();")).toBeGreaterThan(
      source.indexOf('waitForReady(import("/src/main.tsx"))'),
    );
  });

  it("passes an explicit local project independently from display metadata", () => {
    const source = createClientEntrySource({
      projectId: "logical-project",
      hookSourceMaps: false,
      styleHints: false,
      e2eInstallationOracle: false,
    });
    expect(source).toContain('projectId: "logical-project"');
    expect(source).not.toContain("appName:");
  });

  it("hands one host Screenshot provider source to the existing installation", () => {
    const source = createClientEntrySource({
      reviewPageHostEntry: "@dancingai/inspection-page",
      hookSourceMaps: false,
      styleHints: false,
      e2eInstallationOracle: false,
      screenshotProviderEntry: {
        fileId: "/project/src/dancingai-screenshot-provider.ts",
        importSpecifier: "/src/dancingai-screenshot-provider.ts",
      },
    });

    expect(source.match(/installDebugTools\(/g)).toHaveLength(1);
    expect(source.match(/createClientScreenshotProviderAuthority\(/g)).toHaveLength(1);
    expect(source).toContain(
      'import * as dancingAiScreenshotProviderModule from "/src/dancingai-screenshot-provider.ts"',
    );
    expect(source).toContain("screenshotProviderSource: __dancingaiScreenshotProviderAuthority");
    expect(source).toContain("const provider = providerModule.default");
    expect(source).toContain("const screenshotHost = providerModule.screenshotHost");
    expect(source).toContain("__dancingaiScreenshotProviderAuthority.register(provider)");
    expect(source).toContain(
      "__dancingaiScreenshotProviderAuthority.register(provider, screenshotHost)",
    );
    expect(source).toContain("__dancingaiScreenshotProviderRegistration.update(provider)");
    expect(source).toContain(
      "__dancingaiScreenshotProviderRegistration.update(provider, screenshotHost)",
    );
    expect(source).not.toContain("screenshotHost.manifest");
    expect(source).not.toContain("screenshotHost.authority");
    expect(source).not.toContain("screenshotHost.getSnapshot");
    expect(source).toContain('import.meta.hot.accept("/src/dancingai-screenshot-provider.ts"');
    expect(source).toContain("__dancingaiRemoveScreenshotProvider");
    expect(source).toContain("__dancingaiInstallation.dispose()");
    expect(source).toContain("__dancingaiScreenshotProviderAuthority.dispose()");
    expect(source.indexOf("__dancingaiInstallation.dispose()")).toBeLessThan(
      source.indexOf("__dancingaiScreenshotProviderAuthority.dispose()"),
    );
  });

  it("limits the opt-in oracle to readiness, reconnect, and opaque continuity", () => {
    const source = createClientEntrySource({
      reviewPageHostEntry: "@dancingai/inspection-page",
      hookSourceMaps: false,
      styleHints: false,
      e2eInstallationOracle: true,
    });

    expect(source.match(/installDebugTools\(/g)).toHaveLength(1);
    expect(source).toContain("identityStatus");
    expect(source).toContain("identityReady");
    expect(source).toContain("reconnect()");
    expect(source).not.toContain("@dancingai/client/installation");
    expect(createE2eInstallationOracleSource()).toBe(
      `export { dancingAiE2eInstallationOracle } from ${JSON.stringify(VIRTUAL_CLIENT_ENTRY_ID)};`,
    );
  });
});
