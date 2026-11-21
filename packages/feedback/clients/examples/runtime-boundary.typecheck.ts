import type { ProjectInitialization, Annotation } from "../../src/model/index.js";
import { parseClientCommandRequest, parseClientCommandResult, parseClientReceiptLookup, callClientCommand, callClientQuery, type CommandKey, type CommandResult } from "../../src/clients/index.js";

/** @aiPurpose Checks inferred public parser result types against a real package export. @aiUsage Compile only; runtime behavior and provider integration have separate checks. */
export function inspectInitialization(key: CommandKey<"initializeProject">, input: unknown) {
  const request = parseClientCommandRequest("initializeProject", input);
  if (request.ok) { const plan: ProjectInitialization = request.value.initialization; void plan; }
  const response = parseClientCommandResult(key, input);
  if (response.ok && response.value.status === "committed") {
    const plan: ProjectInitialization = response.value.receipt.value;
    // @ts-expect-error The operation-specific tuple is not an annotation command result.
    const annotation: Annotation = response.value.receipt.value;
    void plan; void annotation;
  }
  const lookup = parseClientReceiptLookup(key, input);
  if (lookup.ok && lookup.value.status === "found") {
    const plan: ProjectInitialization = lookup.value.receipt.value;
    // @ts-expect-error The receipt operation remains initializeProject.
    const wrong: CommandKey<"submitCapture"> = lookup.value.receipt.key;
    void plan; void wrong;
  }
}

/** @aiPurpose Checks that public delivery helpers retain operation-specific values. @aiUsage Compile only; callbacks stand for Product's authoritative operations. */
export async function inspectCalls(key: CommandKey<"initializeProject">, dispatch: () => Promise<unknown>) {
  const result: CommandResult<"initializeProject"> = await callClientCommand(key, dispatch);
  if (result.status === "committed") { const plan: ProjectInitialization = result.receipt.value; void plan; }
  const lookup = await callClientQuery(dispatch, input => parseClientReceiptLookup(key, input));
  if (lookup.ok && lookup.value.status === "found") { const plan: ProjectInitialization = lookup.value.receipt.value; void plan; }
}
