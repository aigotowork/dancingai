import { parseContract } from "./boundary.js";
import { rejected, snapshot } from "./internal.js";
import type { CandidateSelection, DomainResult, Resolution, ResolutionCandidate, Revision, Target } from "./types.js";

/** @aiPurpose Validates a resolution against the historical target and actual observed resource/revision. @aiUsage The application maps source observations to canonical IDs before creating the resolution. */
export function validateResolution(resolution: Resolution, target: Target, observedRevision: Revision): DomainResult<true> {
  const parsed = parseContract("resolution", resolution);
  if (!parsed.ok) return parsed;
  const parsedRevision = parseContract("revision", observedRevision);
  if (!parsedRevision.ok) return parsedRevision;
  if (resolution.targetId !== target.targetId) return rejected("validation", "resolution refers to another captured target");
  if (observedRevision.resourceId !== target.resourceId) return rejected("validation", "observed revision belongs to another resource");
  if (resolution.requestedRevisionId && resolution.requestedRevisionId !== observedRevision.revisionId) return rejected("validation", "requested revision does not match observed revision");
  if (resolution.resolvedRevisionId && resolution.resolvedRevisionId !== observedRevision.revisionId) return rejected("validation", "resolved revision does not match observed revision");
  if (resolution.candidates.some(c => c.resourceId !== target.resourceId || c.revisionId !== observedRevision.revisionId)) return rejected("validation", "candidate reference does not match observed resource/revision");
  return { ok: true, value: true };
}

/** @aiPurpose Selects the explicitly named complete candidate independently of array order. @aiUsage This checks immutable IDs only; Sources must separately validate current document/generation before Open. */
export function selectResolutionCandidate(input: { readonly resolution: Resolution; readonly selection: CandidateSelection; readonly target: Target; readonly observedRevision: Revision }): DomainResult<ResolutionCandidate> {
  const choice = parseContract("candidateSelection", input.selection);
  if (!choice.ok) return choice;
  const valid = validateResolution(input.resolution, input.target, input.observedRevision);
  if (!valid.ok) return valid;
  if (input.selection.resolutionId !== input.resolution.resolutionId) return rejected("validation", "candidate selection belongs to another resolution attempt");
  const candidate = input.resolution.candidates.find(c => c.candidateId === input.selection.candidateId);
  if (!candidate) return rejected("validation", "candidate selection is unknown in this resolution attempt");
  return { ok: true, value: snapshot(candidate) };
}
