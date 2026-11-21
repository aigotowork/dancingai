/** @aiPurpose Define development integration options and mutually exclusive authority modes. */
import type { InstallDebugToolsOptions } from "@dancingai/inspection/client";
import type { LocalProjectDevelopmentOptions } from "./local-project/contracts.js";
import { validateReviewPageHostEntry } from "./page-host/generated-source.js";
import { validateAdapterContextEntryOption } from "./adapter-context/generated-source.js";
import { validateScreenshotProviderEntryOption } from "./runtime-review/generated-source.js";
import type { TrustedDevelopmentHostOptions } from "./trusted-host/contracts.js";

/** Public configuration accepted by the Vite plugin factory. */
export interface DebugToolsPluginOptions {
  /** Full component integration; builds retain instrumentation only by explicit opt-in. */
  componentRuntime?: {endpoint?: string; includeInBuild?: boolean; projectId?: string};
  localProject?: LocalProjectDevelopmentOptions;
  enabled?: boolean;
  /** Browser bootstrap adapter; vinext uses its browser entry instead of HTML transforms. */
  framework?: "vite" | "vinext";
  /** Explicit ancestor of the Vite root; include/exclude and source identity are relative to it. */
  sourceRoot?: string;
  authentication?: TrustedDevelopmentHostOptions;
  serverUrl?: string;
  /** Plain finite data copied at plugin creation; omitted preserves Client's metadata-only default. */
  networkCapture?: InstallDebugToolsOptions["networkCapture"];
  /** Explicit local evidence scope, independent of application display name; must match the local Server. */
  projectId?: string;
  adapterContextEntry?: string;
  screenshotProviderEntry?: string;
  /** Optional root-relative or installed module default-exporting ReviewPageHostMount. */
  reviewPageHostEntry?: string;
  wrapper?: false;
  inject?: {
    debugId?: boolean;
    debugMeta?: boolean;
    hookSourceMap?: boolean;
    styleHints?: boolean;
    runtimeEntry?: boolean;
  };
  include?: string[];
  exclude?: string[];
  components?: {
    include?: string[];
    exclude?: string[];
    injectThirdPartyComponents?: boolean;
  };
  production?: {
    removeDebugProps?: boolean;
    removeDebugMeta?: boolean;
  };
}

/** Validates public options independently of Vite hook state. */
export function validateDebugToolsPluginOptions(
  options: DebugToolsPluginOptions,
  command: "serve" | "build",
): void {
  if (options.componentRuntime && (options.localProject || options.authentication || options.reviewPageHostEntry || options.inject?.runtimeEntry === false))
    throw new TypeError('componentRuntime owns Runtime bootstrap; do not combine legacy host/bootstrap options');
  if (options.framework !== undefined && options.framework !== "vite" && options.framework !== "vinext")
    throw new TypeError("framework must be vite or vinext");
  if (options.sourceRoot !== undefined && (typeof options.sourceRoot !== "string" || !options.sourceRoot.trim() || options.sourceRoot.includes("\0")))
    throw new TypeError("sourceRoot must be a non-empty filesystem path");
  if (options.localProject !== undefined) {
    if (options.authentication !== undefined || options.projectId !== undefined || options.serverUrl !== undefined)
      throw new TypeError("localProject owns projectId/serverUrl and cannot use authentication");
    if (typeof options.localProject.registration?.connect !== "function" || typeof options.localProject.registration.readProject !== "function")
      throw new TypeError("localProject.registration connect/readProject must be callable");
    if (options.inject?.runtimeEntry === false)
      throw new TypeError("localProject requires the generated Runtime entry");
  }
  if (
    options.projectId !== undefined &&
    (typeof options.projectId !== "string" ||
      options.projectId.length === 0 ||
      options.projectId.length > 256 ||
      options.projectId.includes("\0") ||
      options.projectId.trim() !== options.projectId)
  )
    throw new TypeError("projectId must be a canonical non-empty string of at most 256 characters");
  if (options.projectId !== undefined && options.authentication !== undefined)
    throw new TypeError("projectId is local-only; authentication.binding owns project scope");
  validateReviewPageHostEntry(options.reviewPageHostEntry);
  validateAdapterContextEntryOption(options.adapterContextEntry);
  validateScreenshotProviderEntryOption(options.screenshotProviderEntry);
  if (options.components?.injectThirdPartyComponents) {
    throw new Error("components.injectThirdPartyComponents is not supported in Phase 2");
  }
  if (options.inject?.debugMeta !== false && options.inject?.debugId === false) {
    throw new Error("inject.debugMeta requires inject.debugId");
  }
  if (
    command === "build" &&
    (options.production?.removeDebugProps === false ||
      options.production?.removeDebugMeta === false)
  ) {
    throw new Error("Production debug removal cannot be disabled");
  }
}
