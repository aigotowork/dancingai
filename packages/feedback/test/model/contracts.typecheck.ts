import { asProjectId, asResourceId, type AnnotationWorkflow, type Evidence, type JsonValue, type LineRange, type ResourceId } from "@dancingai/feedback/history-model";

/** @aiPurpose Checks consumer-visible declaration guarantees. @aiUsage Compile after building; this file is not executed. */
export function verifyTypes(evidence: Evidence) {
  const resource: ResourceId = asResourceId("r1");
  // @ts-expect-error Project identity must never substitute for resource identity.
  const wrongResource: ResourceId = asProjectId("p1");
  // @ts-expect-error No canonical compatibility alias exists for processing.
  const workflow: AnnotationWorkflow = "processing";
  // @ts-expect-error JSON excludes undefined and external objects.
  const json: JsonValue = { bad: undefined };
  // @ts-expect-error Capture-time missing evidence cannot contain a digest.
  const missing: Evidence = { ...evidence, completeness: "missing", digest: "sha256:deadbeef", gap: { code: "missing-evidence", severity: "warning", description: "absent", canContinue: true } };
  // @ts-expect-error Domain evidence references are immutable.
  evidence.evidenceId = "another";
  // @ts-expect-error D-008 requires paired columns.
  const unpaired: LineRange = { startLine: 1, startColumn: 2, endLine: 2 };
  return [unpaired, resource, wrongResource, workflow, json, missing];
}
