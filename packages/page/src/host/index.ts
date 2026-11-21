/** Local-first adapter for an already admitted Client; Runtime is an explicit import boundary. */
import type { ClientPageHostBridge, ClientPageHostMount } from "@dancingai/inspection/client";
import type { IssueRecord } from "@dancingai/inspection-contracts/protocol";
import type { DevtoolsAuthenticationOptions } from "@dancingai/api/inspection/transport";
import { mountInspectionPage } from "../runtime.js";

/** Vite supplies an exact admitted endpoint. This adapter never installs a Client or derives a grant. */
export interface ReviewPageHostOptions { readonly serverUrl?: string; readonly inspectionClientUrl?: string; readonly formatIssueHandoff?: (issue: IssueRecord) => string; readonly authentication?: DevtoolsAuthenticationOptions; readonly closeHost: () => void; }

/** Runtime hosts mount the original Workspace directly; no local shell or nested full-check entry. */
export function mountReviewPageHost(bridge: ClientPageHostBridge, options: ReviewPageHostOptions): ClientPageHostMount & { open(): void } {
  const mount = mountInspectionPage(bridge, {
    closeHost: options.closeHost,
    ...(options.serverUrl === undefined ? {} : { serverUrl: options.serverUrl }),
    ...(options.inspectionClientUrl === undefined ? {} : { inspectionClientUrl: options.inspectionClientUrl }),
    ...(options.authentication === undefined ? {} : { authentication: options.authentication }),
    ...(options.formatIssueHandoff === undefined ? {} : { formatIssueHandoff: options.formatIssueHandoff }),
  });
  return { element: mount.element, open: mount.open, dispose: mount.dispose };
}
export default mountReviewPageHost;
