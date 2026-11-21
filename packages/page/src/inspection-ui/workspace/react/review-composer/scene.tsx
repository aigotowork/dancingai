import { type IssueEvidenceLane, MAX_ISSUE_ANNOTATION_LENGTH } from "@dancingai/inspection-contracts/protocol";
import { Button, Status } from "../../../presentation/foundation/index.js";
import { Camera, RotateCcw, Send } from "lucide-react";
import { useEffect, useId, useState } from "react";
import type { DevtoolsReviewSeverity } from "../../review-composer/model.js";
import type { ReviewComposerView as DevtoolsViewModel } from "../../review-composer/projection.js";
import {
  CapabilityState,
  capability,
  FeatureSection,
  formatTimestamp,
  ResourceState,
} from "../resource.js";

export interface StandaloneReviewCommands {
  startReviewWithSelected(): void;
  startReviewRegion(): void;
  updateReviewAnnotation(annotation: string): void;
  setReviewSeverity(severity: DevtoolsReviewSeverity): void;
  setReviewScreenshot(include: boolean): void;
  refreshReviewEvidence(): void;
  refreshReviewCapturePlan(): void;
  submitReview(): void;
  cancelReview(): void;
  recoverReviewDraft(): void;
  acknowledgeReviewOutcome(): void;
  refreshIssues(): void;
}

type PendingConfirmation = "replace-selected" | "replace-region" | "discard" | null;

/**
 * @aiPurpose Compose creation-only New Review with a pinned target and explicit draft recovery.
 * @aiUsage Supply the current view projection and delegate commands to the existing application.
 * @aiBehavior Own only draft confirmation and keyboard focus; Issue detail remains shell-owned.
 */
export function StandaloneReview({
  commands,
  onOpenIssue,
  viewModel,
}: {
  readonly commands: StandaloneReviewCommands;
  readonly onOpenIssue: (issueId: string) => void;
  readonly viewModel: DevtoolsViewModel;
}) {
  const draft = viewModel.review.draft;
  const annotationId = useId();
  const support = capability(viewModel, "review-issues");
  const [pending, setPending] = useState<PendingConfirmation>(null);
  useEffect(() => setPending(null), [draft.target, draft.recovery]);
  const dirty =
    draft.annotation.trim().length > 0 || draft.severity !== "bug" || draft.includeScreenshot;
  const requestReplacement = (next: Exclude<PendingConfirmation, "discard" | null>) => {
    if (dirty) setPending(next);
    else runReplacement(next, commands);
  };
  const requestDiscard = () => {
    if (dirty || draft.recovery) setPending("discard");
    else commands.cancelReview();
  };

  return (
    <div className="dai-standalone-workbench__content dai-standalone-review">
      <header className="dai-standalone-target">
        <div>
          <p>Review target</p>
          <h2>{viewModel.review.targetLabel ?? "No target pinned"}</h2>
          <span>
            {draft.target === null
              ? "Select a current component or page region."
              : draft.annotation.trim() || "Ready for an annotation."}
          </span>
        </div>
        <Status tone={draft.failure === null ? "neutral" : "negative"}>{draft.status}</Status>
      </header>
      <section aria-label="Review workbench" className="dai-standalone-detail">
        <ReviewReadiness readiness={viewModel.review.readiness} />
        <DraftRecovery commands={commands} viewModel={viewModel} onDiscard={requestDiscard} />
        {pending !== null && (
          <DiscardConfirmation
            onCancel={() => setPending(null)}
            onConfirm={() => {
              if (pending === "discard") commands.cancelReview();
              else runReplacement(pending, commands);
              setPending(null);
            }}
            pending={pending}
          />
        )}
        {support.status !== "available" ? (
          <CapabilityState capability={support} label="Review and Issues" />
        ) : draft.status === "submitted" && draft.issueId !== null ? (
          <ReviewCompletion
            commands={commands}
            issueId={draft.issueId}
            onOpenIssue={onOpenIssue}
            outcome={draft.result?.status ?? "created"}
            failure={draft.failure?.message}
          />
        ) : (
          <div className="dai-standalone-feature-stack">
            <FeatureSection title="Pinned target">
              <div className="dai-standalone-review-target">
                <div>
                  <strong>{viewModel.review.targetLabel ?? "No target pinned"}</strong>
                  <p>
                    {draft.target === null
                      ? "A target is required before submission."
                      : `Selected ${formatTimestamp(draft.target.selectedAt)}`}
                  </p>
                </div>
                <div>
                  <Button
                    disabled={
                      viewModel.selectedComponentId === null ||
                      draft.status === "submitting" ||
                      draft.submissionUncertain
                    }
                    onClick={() => requestReplacement("replace-selected")}
                  >
                    {draft.target === null ? "Use selected component" : "Replace with selected"}
                  </Button>
                  <Button
                    disabled={
                      viewModel.canSelectRegion === false ||
                      draft.status === "submitting" ||
                      draft.submissionUncertain
                    }
                    onClick={() => requestReplacement("replace-region")}
                  >
                    Select region
                  </Button>
                </div>
              </div>
              {draft.status === "selecting" && (
                <ResourceState
                  action={requestDiscard}
                  actionLabel="Cancel selection"
                  message="Select a component or region in the inspected page."
                  status="loading"
                />
              )}
            </FeatureSection>

            {draft.target !== null && (
              <>
                <FeatureSection title="Annotation">
                  <fieldset className="dai-standalone-severity">
                    <legend>Feedback type</legend>
                    {(["bug", "suggestion", "question"] as const).map((severity) => (
                      <label key={severity}>
                        <input
                          checked={draft.severity === severity}
                          disabled={
                            draft.status === "submitting" ||
                            draft.submission !== null ||
                            draft.submissionUncertain
                          }
                          name="standalone-review-severity"
                          onChange={() => commands.setReviewSeverity(severity)}
                          type="radio"
                          value={severity}
                        />
                        <span>{severity}</span>
                      </label>
                    ))}
                  </fieldset>
                  <label className="dai-standalone-field" htmlFor={annotationId}>
                    <span>
                      Annotation{" "}
                      <small>
                        {draft.annotation.length}/{MAX_ISSUE_ANNOTATION_LENGTH}
                      </small>
                    </span>
                    <textarea
                      disabled={
                        draft.status === "submitting" ||
                        draft.submission !== null ||
                        draft.submissionUncertain
                      }
                      id={annotationId}
                      maxLength={MAX_ISSUE_ANNOTATION_LENGTH}
                      onChange={(event) =>
                        commands.updateReviewAnnotation(event.currentTarget.value)
                      }
                      placeholder="Describe the observed issue"
                      rows={5}
                      value={draft.annotation}
                    />
                  </label>
                  <label className="dai-standalone-checkbox">
                    <input
                      checked={draft.includeScreenshot}
                      disabled={
                        draft.status === "submitting" ||
                        draft.submission !== null ||
                        draft.submissionUncertain
                      }
                      onChange={(event) =>
                        commands.setReviewScreenshot(event.currentTarget.checked)
                      }
                      type="checkbox"
                    />
                    <Camera aria-hidden="true" size={16} />
                    Request one optional Screenshot
                  </label>
                </FeatureSection>

                <SubmissionOutcome viewModel={viewModel} />
                <div className="dai-standalone-form-actions">
                  <Button
                    variant="primary"
                    disabled={!viewModel.review.canSubmit || draft.status === "submitting"}
                    onClick={commands.submitReview}
                  >
                    <Send aria-hidden="true" size={16} />
                    {draft.status === "submitting"
                      ? "Creating Issue"
                      : draft.status === "error"
                        ? "Retry create Issue"
                        : "Create Issue"}
                  </Button>
                  <Button disabled={draft.status === "submitting"} onClick={requestDiscard}>
                    Discard
                  </Button>
                </div>
                <CapturePlan commands={commands} viewModel={viewModel} />
                <details className="dai-standalone-disclosure">
                  <summary>Optional recent timeline</summary>
                  <ReviewTimeline commands={commands} viewModel={viewModel} />
                </details>
                <details className="dai-standalone-disclosure">
                  <summary>Target technical details</summary>
                  {draft.target.target.type === "component" && (
                    <code>{draft.target.target.componentId}</code>
                  )}
                  <p>Selected {formatTimestamp(draft.target.selectedAt)}</p>
                </details>
              </>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

function ReviewReadiness({
  readiness,
}: {
  readonly readiness: DevtoolsViewModel["review"]["readiness"];
}) {
  const tone = readiness.status === "ready" ? "positive" : "warning";
  const message =
    readiness.status === "ready"
      ? "Live review ready"
      : readiness.status === "requires-session"
        ? "Choose a live runtime"
        : readiness.status === "runtime-pending"
          ? "Runtime readiness is still loading"
          : readiness.status === "disconnected"
            ? "Runtime disconnected"
            : "Review unavailable for this runtime";
  return (
    <section aria-label="Review readiness" className="dai-standalone-review-readiness">
      <div data-state={readiness.status}>
        <Status tone={tone}>{message}</Status>
        {readiness.blockers.length > 0 && <small>{readiness.blockers.join(", ")}</small>}
      </div>
    </section>
  );
}

function CapturePlan({
  commands,
  viewModel,
}: {
  readonly commands: StandaloneReviewCommands;
  readonly viewModel: DevtoolsViewModel;
}) {
  const resource = viewModel.review.draft.capturePlan;
  const rows = capturePlanRows(viewModel);
  const limited = rows.filter(
    ([, intent, readiness]) =>
      intent !== "not requested" && intent !== "not-requested" && readiness !== "ready",
  );
  return (
    <>
      <p>
        Creating the Issue will request supported state, layout and recent evidence. Some evidence
        may be missing.
      </p>
      {limited.length > 0 && (
        <p className="dai-standalone-warning">
          Evidence limits:{" "}
          {limited
            .map(([label, , readiness, reason]) => `${label}: ${reason ?? readiness}`)
            .join("; ")}
          .
        </p>
      )}
      {resource.status === "error" && (
        <p className="dai-standalone-warning" aria-live="polite">
          Capture plan unavailable: {resource.failure.message}. Annotation can still be submitted.
        </p>
      )}
      {(resource.status === "ready" || resource.status === "empty") &&
        resource.data.status === "unavailable" && (
          <p className="dai-standalone-warning" aria-live="polite">
            Capture plan unavailable for this runtime: {resource.data.reason}. Annotation can still
            be submitted.
          </p>
        )}
      <details className="dai-standalone-disclosure">
        <summary>Capture plan</summary>
        <div className="dai-standalone-feature-toolbar">
          <p>At submit, the runtime will attempt only the supported lanes shown below.</p>
          <Button
            disabled={resource.status === "loading"}
            onClick={commands.refreshReviewCapturePlan}
          >
            <RotateCcw aria-hidden="true" size={16} />
            {resource.status === "loading" ? "Checking plan" : "Refresh plan"}
          </Button>
        </div>
        <ul className="dai-standalone-plan">
          {rows.map(([label, intent, readiness, reason]) => (
            <li key={label}>
              <span>
                <strong>{label}</strong>
                {reason && <small>{reason}</small>}
              </span>
              <span data-evidence-status={readiness}>
                {intent} / {readiness}
              </span>
            </li>
          ))}
        </ul>
      </details>
    </>
  );
}

function capturePlanRows(
  viewModel: DevtoolsViewModel,
): ReadonlyArray<readonly [string, string, string, string | null]> {
  const draft = viewModel.review.draft;
  const resource = draft.capturePlan;
  if (
    (resource.status === "ready" || resource.status === "empty") &&
    resource.data.status === "available"
  ) {
    return (
      Object.entries(resource.data.plan.lanes) as Array<
        readonly [IssueEvidenceLane, (typeof resource.data.plan.lanes)[IssueEvidenceLane]]
      >
    ).map(([lane, plan]) => [
      laneLabel(lane),
      // Preview receives only selection; this draft owns the optional screenshot request intent.
      lane === "screenshot"
        ? draft.includeScreenshot
          ? "requested at submit"
          : "not requested"
        : plan.intent,
      plan.readiness,
      lane === "screenshot" && !draft.includeScreenshot
        ? "Optional lane defaults off"
        : (plan.reason ?? null),
    ]);
  }
  return (
    [
      "state",
      "visual",
      "operation",
      "browser",
      "anomaly",
      "diff",
      "timeline",
      "screenshot",
    ] as const
  ).map((lane) => [
    laneLabel(lane),
    lane === "screenshot" && !draft.includeScreenshot ? "not requested" : "requested at submit",
    "unknown",
    lane === "screenshot" && !draft.includeScreenshot ? "Optional lane defaults off" : null,
  ]);
}

function ReviewTimeline({
  commands,
  viewModel,
}: {
  readonly commands: StandaloneReviewCommands;
  readonly viewModel: DevtoolsViewModel;
}) {
  const support = capability(viewModel, "recent-timeline");
  const resource = viewModel.review.draft.evidence;
  return (
    <FeatureSection title="Optional recent timeline">
      <p>This preview never determines the evidence returned with the created Issue.</p>
      {support.status === "available" ? (
        <>
          <Button disabled={resource.status === "loading"} onClick={commands.refreshReviewEvidence}>
            {resource.status === "loading" ? "Collecting" : "Load timeline preview"}
          </Button>
          {resource.status === "error" && (
            <p className="dai-standalone-warning" aria-live="polite">
              Timeline unavailable: {resource.failure.message}. Annotation can still be submitted.
            </p>
          )}
          {(resource.status === "ready" || resource.status === "empty") && (
            <p className="dai-standalone-muted">
              {resource.data.status === "found"
                ? `${resource.data.events.length} recent event(s) available.`
                : `Timeline ${resource.data.status}.`}
            </p>
          )}
        </>
      ) : (
        <p className="dai-standalone-warning" aria-live="polite">
          Recent timeline is currently unavailable. Annotation can still be submitted.
        </p>
      )}
    </FeatureSection>
  );
}

function SubmissionOutcome({ viewModel }: { readonly viewModel: DevtoolsViewModel }) {
  const draft = viewModel.review.draft;
  if (draft.failure !== null) {
    return (
      <p className="dai-standalone-error" role="alert">
        {draft.failure.message}
      </p>
    );
  }
  if (draft.result?.status === "not-found") {
    return (
      <p className="dai-standalone-warning" aria-live="polite">
        Component {draft.result.componentId} is no longer mounted. Replace the target and retry.
      </p>
    );
  }
  if (draft.result?.status === "unavailable") {
    return (
      <p className="dai-standalone-warning" aria-live="polite">
        Issue service unavailable: {draft.result.code}: {draft.result.message}
      </p>
    );
  }
  return null;
}

function ReviewCompletion({
  commands,
  issueId,
  onOpenIssue,
  outcome,
  failure,
}: {
  readonly commands: StandaloneReviewCommands;
  readonly issueId: string;
  readonly onOpenIssue: (issueId: string) => void;
  readonly outcome: string;
  readonly failure?: string | undefined;
}) {
  return (
    <div className="dai-standalone-completion" aria-live="polite">
      <Status tone="positive">Issue {outcome}</Status>
      <h3>Review preserved</h3>
      {failure && (
        <p role="alert">
          Issue saved; opening its view failed: {failure}. Open the same Issue to retry reading.
        </p>
      )}
      <p>
        <code>{issueId}</code>
      </p>
      <p>The returned Issue is the evidence authority for this Review.</p>
      <div>
        <Button onClick={() => onOpenIssue(issueId)}>Open Issue</Button>
        <Button onClick={commands.startReviewWithSelected}>Start another Review</Button>
      </div>
    </div>
  );
}

function DiscardConfirmation({
  onCancel,
  onConfirm,
  pending,
}: {
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
  readonly pending: Exclude<PendingConfirmation, null>;
}) {
  const replacement = pending !== "discard";
  return (
    <div className="dai-standalone-confirmation" role="alert">
      <p>
        {replacement
          ? "Replacing the pinned target discards the current annotation and options."
          : "Discard the saved and current Review draft and release its target?"}
      </p>
      <div>
        <Button onClick={onConfirm}>{replacement ? "Discard and replace" : "Discard draft"}</Button>
        <Button onClick={onCancel}>Keep draft</Button>
      </div>
    </div>
  );
}

function runReplacement(
  pending: "replace-selected" | "replace-region",
  commands: StandaloneReviewCommands,
): void {
  if (pending === "replace-selected") commands.startReviewWithSelected();
  else commands.startReviewRegion();
}

function laneLabel(lane: IssueEvidenceLane): string {
  if (lane === "operation") return "Operation history";
  return lane[0]?.toUpperCase() + lane.slice(1);
}

function DraftRecovery({
  commands,
  viewModel,
  onDiscard,
}: {
  readonly commands: StandaloneReviewCommands;
  readonly viewModel: DevtoolsViewModel;
  readonly onDiscard: () => void;
}) {
  const draft = viewModel.review.draft;
  const unknown = draft.submissionUncertain || draft.recovery?.outcome === "unknown";
  if (!draft.recovery && !unknown) return null;
  return (
    <section aria-label="Saved Review draft" className="dai-standalone-feature-stack">
      <p aria-live="polite">
        {unknown
          ? "Submission outcome unknown. Check Issues before deciding whether to resend the unchanged original request."
          : draft.target
            ? "Create Issue is blocked by a saved draft. Use saved text to replace the current text, or discard the draft and start over."
            : "Create Issue is blocked by a saved draft. Choose a new target to use saved text, or discard the draft and start over."}
      </p>
      {draft.recovery && <blockquote>{draft.recovery.annotation}</blockquote>}
      {(draft.submission ?? draft.recovery?.submission) && (
        <p>
          Original request{" "}
          <code>{(draft.submission ?? draft.recovery?.submission)?.params.clientMutationId}</code>
        </p>
      )}
      {draft.recovery?.result && "issue" in draft.recovery.result && (
        <p>
          Original saved Issue <code>{draft.recovery.result.issue.id}</code>. Revalidate its
          original scope before opening.
        </p>
      )}
      {draft.recovery?.outcome === "unknown" && (
        <p>
          The original authority was withdrawn. This saved reference cannot submit to the newly
          selected runtime.
        </p>
      )}
      {unknown ? (
        <>
          <Button onClick={commands.refreshIssues}>Refresh Issues to check outcome</Button>
          <Button
            disabled={draft.recovery !== null || draft.submission === null}
            onClick={commands.acknowledgeReviewOutcome}
          >
            I checked Issues; allow the original request
          </Button>
        </>
      ) : (
        <>
          <Button disabled={!draft.target} onClick={commands.recoverReviewDraft}>
            Use saved text
          </Button>
          <Button onClick={onDiscard}>Discard draft and start over</Button>
        </>
      )}
    </section>
  );
}

export { StandaloneReview as ReviewComposer };
