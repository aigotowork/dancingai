/** @aiPurpose Present Inspection resolution decisions and honest recovery separately from Feedback acceptance. */
import { type IssueRecord, MAX_ISSUE_NOTE_LENGTH } from "@dancingai/inspection-contracts/protocol";
import { Button } from "../../../presentation/foundation/index.js";
import { useId } from "react";
import type { IssueResolutionState } from "../../resolution/model.js";

export interface IssueResolutionPresentationCommands {
  resolveIssue(issueId: string, resolved: boolean, note?: string): void;
  acknowledgeIssueResolution(): void;
}
/**
 * @aiPurpose Keep unknown outcomes visible independently of current detail.
 * @aiUsage Render outside the selected Issue panel and retain the state across host resets.
 */
export function IssueResolutionRecovery({ resolution, commands }: {
  readonly resolution: IssueResolutionState;
  readonly commands: Pick<IssueResolutionPresentationCommands, "acknowledgeIssueResolution">;
}) {
  if (resolution.status !== "unknown") return null;
  const attempt = resolution.attempt;
  return <section aria-label="Uncertain Inspection resolution" className="dai-standalone-warning" role="status">
    <p>The original Inspection resolution outcome is unknown. It may have changed the Issue. Nothing will be retried automatically.</p>
    {attempt && <>
      <p>Original target: {attempt.scope.projectId} / {attempt.scope.sessionId} / {attempt.params.issueId}; {attempt.params.action} at revision {attempt.params.expectedRevision}.</p>
      {attempt.params.note && <p>Original note: {attempt.params.note}</p>}
    </>}
    <p>Read the current Issue explicitly before making another decision. Its current status does not prove this attempt succeeded.</p>
    <Button disabled={resolution.pending} onClick={() => commands.acknowledgeIssueResolution()}>Acknowledge unknown outcome</Button>
    {resolution.pending && <p>The original request is still settling.</p>}
  </section>;
}
/**
 * @aiPurpose Render a known canonical outcome or pre-dispatch refusal.
 * @aiUsage Pass the single action state; refresh failure never changes a known result.
 */
export function IssueResolutionNotice({ resolution }: { readonly resolution: IssueResolutionState }) {
  if (resolution.status === "error" && resolution.failure)
    return <p className="dai-standalone-error" role="alert">{resolution.failure.message}</p>;
  const result = resolution.result;
  if (!result) return null;
  if (result.status === "conflict") return <p className="dai-standalone-warning" aria-live="polite">Issue changed elsewhere at revision {result.currentRevision}. Review current facts and decide again; the action was not replayed.</p>;
  if (result.status === "not-found") return <p className="dai-standalone-warning" aria-live="polite">Issue no longer exists in this session.</p>;
  if (result.status === "unavailable") return <p className="dai-standalone-warning" aria-live="polite">Issue service unavailable: {result.code}: {result.message}</p>;
  if (result.status === "unchanged") return <p aria-live="polite">No change: {result.reason}.</p>;
  return <p aria-live="polite">Inspection Issue revision updated.</p>;
}
/**
 * @aiPurpose Preserve the original displayed-revision note and explicit resolve/reopen control.
 * @aiUsage The host supplies current canonical Issue and write admission; note text remains presentation-owned.
 */
export function IssueResolution({ issue, commands, resolution, note, onNote }: {
  readonly issue: Readonly<IssueRecord>;
  readonly commands: IssueResolutionPresentationCommands;
  readonly resolution: IssueResolutionState;
  readonly note: string;
  readonly onNote: (value: string) => void;
}) {
  const id = useId();
  const resolved = issue.resolution.status === "resolved";
  const saving = resolution.status === "saving";
  const blocked = saving || resolution.pending || resolution.status === "unknown";
  return <section aria-label="Issue resolution" className="dai-standalone-feature-stack">
    <p>Inspection resolution records how this observation was handled. Feedback human acceptance is separate.</p>
    <p>Displayed Issue revision: {issue.revision}</p>
    {issue.resolution.status === "resolved" && issue.resolution.note && <p>Resolution note: {issue.resolution.note}</p>}
    <label htmlFor={id}>Optional resolution note
      <textarea id={id} rows={2} maxLength={MAX_ISSUE_NOTE_LENGTH} value={note} disabled={blocked} onChange={(event) => onNote(event.currentTarget.value)} />
    </label>
    <Button disabled={blocked} onClick={() => commands.resolveIssue(issue.id, !resolved, note)}>{saving ? "Saving" : resolved ? "Reopen" : "Resolve"}</Button>
    <IssueResolutionNotice resolution={resolution} />
  </section>;
}
