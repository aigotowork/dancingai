import {
  isApplicationEntryModule,
  type ResolvedApplicationEntry,
  resolveApplicationEntry,
  validateApplicationEntryOption,
} from "../application-entry/root-relative-entry.js";

export const VIRTUAL_RUNTIME_REVIEW_ENTRY_LIFECYCLE_ID =
  "virtual:dancingai-runtime-review-entry-lifecycle";
export const RESOLVED_VIRTUAL_RUNTIME_REVIEW_ENTRY_LIFECYCLE_ID = `\0${VIRTUAL_RUNTIME_REVIEW_ENTRY_LIFECYCLE_ID}`;

export type ResolvedScreenshotProviderEntry = ResolvedApplicationEntry;

export function validateScreenshotProviderEntryOption(value: unknown): void {
  validateApplicationEntryOption("screenshotProviderEntry", value);
}

export function resolveScreenshotProviderEntry(
  root: string,
  value: string,
): ResolvedScreenshotProviderEntry {
  return resolveApplicationEntry(root, "screenshotProviderEntry", value);
}

export function isScreenshotProviderEntryModule(
  entry: ResolvedScreenshotProviderEntry | undefined,
  id: string,
): boolean {
  return isApplicationEntryModule(entry, id);
}

/** Generates the private prune notification bridge for a host Screenshot provider entry. */
export function createRuntimeReviewEntryLifecycleVirtualModule(): string {
  return [
    "let screenshotProviderPruneHandler;",
    "export function setScreenshotProviderEntryPruneHandler(handler) {",
    "  if (typeof handler !== 'function') throw new TypeError('screenshot provider prune handler must be callable');",
    "  if (screenshotProviderPruneHandler !== undefined) throw new Error('screenshot provider prune handler is already installed');",
    "  screenshotProviderPruneHandler = handler;",
    "  let active = true;",
    "  return () => { if (!active) return; active = false; if (screenshotProviderPruneHandler === handler) screenshotProviderPruneHandler = undefined; };",
    "}",
    "export function notifyScreenshotProviderEntryPruned() { screenshotProviderPruneHandler?.(); }",
    "",
  ].join("\n");
}
