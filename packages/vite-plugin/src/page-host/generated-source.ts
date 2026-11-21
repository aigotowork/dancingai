import { inspectionWebSocketBasePath } from "@dancingai/inspection-contracts/protocol";
/** @aiPurpose Generate optional host evaluation and replacement while Client owns mount/interaction lifetime. */
import { resolveApplicationEntry } from "../application-entry/root-relative-entry.js";
import { createRemoteIssueHandoffSource } from "./remote-handoff-source.js";
import type { TrustedDevelopmentBrowserOptions } from "../trusted-host/contracts.js";

export const PAGE_HOST_LIFECYCLE = "virtual:dancingai-page-host-lifecycle";
export const RESOLVED_PAGE_HOST_LIFECYCLE = `\0${PAGE_HOST_LIFECYCLE}`;

export function validateReviewPageHostEntry(value: unknown): void {
  if (value === undefined) return;
  if (
    typeof value !== "string" ||
    !value.length ||
    value.trim() !== value ||
    /[\\\0?#:]/.test(value) ||
    value.split("/").includes("..") ||
    value.startsWith("//") ||
    value.startsWith(".") ||
    (!value.startsWith("/") && !/^(?:@[\w.-]+\/)?[\w.-]+(?:\/[\w.-]+)*$/.test(value))
  ) {
    throw new TypeError(
      "reviewPageHostEntry must be a root-relative module or installed package entry",
    );
  }
}

export function resolveReviewPageHostEntry(root: string, value: string): string {
  validateReviewPageHostEntry(value);
  return value.startsWith("/")
    ? resolveApplicationEntry(root, "reviewPageHostEntry", value).importSpecifier
    : value;
}

export function createPageHostLifecycleSource(): string {
  return `let close;
export function setPageHostPruneHandler(handler) {
  close = handler;
  return () => { if (close === handler) close = undefined; };
}
export function notifyPageHostPruned() { close?.(); }
`;
}

export function createPageHostPreparationLines(): string[] {
  return [
    "let __dancingaiReviewPageHostLease;",
    "let __dancingaiPageHostGeneration = 0;",
    "const __dancingaiReviewPageHostSearch = typeof globalThis.location === 'object' ? globalThis.location.search : '';",
    "const __dancingaiClosePageHost = () => {",
    "  __dancingaiPageHostGeneration++;",
    "  const lease = __dancingaiReviewPageHostLease;",
    "  __dancingaiReviewPageHostLease = undefined;",
    "  lease?.close();",
    "};",
    "const __dancingaiReleasePageHostPrune = setPageHostPruneHandler(__dancingaiClosePageHost);",
  ];
}

export function createPageHostMountLines(entry: string, serverUrl: string | undefined, authentication?: TrustedDevelopmentBrowserOptions): string[] {
  const client = authentication?.pageClient;
  return [
    "if (isClientReviewPageHostActivation(__dancingaiReviewPageHostSearch)) {",
    ...(authentication?.tokenStorageOrigin ? ["  await __dancingaiPageAuthenticationLifecycle.prepare();"] : []),
    "  const __dancingaiApplyPageHost = (module) => {",
    "    if (__dancingaiEntryDisposed) return;",
    "    const mountReviewPageHost = module.default;",
    "    if (typeof mountReviewPageHost !== 'function') throw new TypeError('reviewPageHostEntry default export must be a synchronous mount');",
    "    __dancingaiClosePageHost();",
    "    __dancingaiReviewPageHostLease = __dancingaiInstallation.openReviewPageHost({",
    "      search: __dancingaiReviewPageHostSearch,",
    "      mount: (bridge) => mountReviewPageHost(bridge, {",
    ...(serverUrl === undefined ? [] : [`        serverUrl: ${JSON.stringify(serverUrl)},`]),
    ...(client === undefined ? [] : [
      `        inspectionClientUrl: ${JSON.stringify(client.url)},`,
      "        authentication: __dancingaiPageAuthenticationLifecycle.options,",
      ...(client.issueReaderOrigin === undefined ? [] : [
        `        formatIssueHandoff: ${createRemoteIssueHandoffSource(client.issueReaderOrigin, authentication!.binding.projectId, authentication!.binding.reviewSessionId, inspectionWebSocketBasePath(client.url, "client"))},`,
      ]),
    ]),
    "        closeHost: () => __dancingaiReviewPageHostLease?.close(),",
    "      }),",
    "    });",
    "  };",
    `  import.meta.hot?.accept(${JSON.stringify(entry)}, (module) => { if (module !== undefined) __dancingaiApplyPageHost(module); });`,
    "  const __dancingaiPageHostPendingGeneration = __dancingaiPageHostGeneration;",
    `  const __dancingaiPageHostModule = await import(${JSON.stringify(entry)});`,
    "  if (__dancingaiPageHostPendingGeneration === __dancingaiPageHostGeneration) __dancingaiApplyPageHost(__dancingaiPageHostModule);",
    "}",
  ];
}
