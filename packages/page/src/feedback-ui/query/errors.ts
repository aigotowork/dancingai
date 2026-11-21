/** @aiPurpose Format canonical errors without converting failed reads into empty results. */
import type { ClientError } from "@dancingai/feedback/clients";

/** @aiPurpose Explain canonical read failures without converting them to empty lists. @aiUsage Preserve the original code in rendered recovery feedback. */
export function queryErrorText(error: ClientError): string {
  const value = error.kind === "domain" ? error.error : error;
  return `${value.code}: ${value.message}`;
}

