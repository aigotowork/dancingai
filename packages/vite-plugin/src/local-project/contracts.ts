/** @aiPurpose Keep the Vite adapter independent of API-owned project descriptor schemas. */
import type { LocalProjectConnection, LocalProjectIdentity } from "@dancingai/inspection/client";

/** @aiPurpose Supply Node-owned registration and a browser-safe endpoint projection.
 * @aiUsage Compose API projectRegistration in vite.config; Vite never initializes stores. */
export interface LocalProjectDevelopmentOptions {
  readonly registration: {
    /** Read authoritative project metadata locally, without a Server request or store initialization. */
    readProject(): Promise<LocalProjectIdentity>;
    /** Failures may carry a public Client failure code; API conflict + reason=removed preserves explicit restore authority. Raw messages are not sent to the page. */
    connect(signal: AbortSignal): Promise<LocalProjectConnection>;
  };
  /** Show a small actual connection indicator; defaults to true. */
  readonly status?: boolean;
}
