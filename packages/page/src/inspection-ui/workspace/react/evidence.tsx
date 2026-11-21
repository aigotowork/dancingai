import type {
  EvidenceAvailability,
  GetIssueScreenshotResult,
  GetIssueTraceResult,
  IssueRecord,
  IssueTimelineEvidence,
  TimelineEvent,
} from "@dancingai/inspection-contracts/protocol";
import { Button } from "../../presentation/foundation/index.js";
import { Image } from "lucide-react";
import { useState } from "react";
import type { IssueWorkspaceView as DevtoolsViewModel } from "../model.js";
import type { StandaloneIssuesCommands } from "./detail.js";
import { FeatureSection, formatTimestamp } from "./resource.js";

type EvidenceItem = readonly [string, EvidenceAvailability | IssueTimelineEvidence];
type EvidenceGroup =
  | "captured"
  | "captured-empty"
  | "limited"
  | "unavailable"
  | "error"
  | "not-requested";

/**
 * @aiPurpose Render canonical evidence availability and explicitly loaded screenshot bytes.
 * @aiUsage Supply the selected validated record and Issue commands; never infer evidence from other tabs.
 */
export function IssueEvidence(
  props: { readonly issue: IssueRecord } & (
    | { readonly mode: "retained" }
    | {
        readonly mode?: "live";
        readonly commands: StandaloneIssuesCommands;
        readonly viewModel: DevtoolsViewModel;
      }
  ),
) {
  const { issue } = props;
  const items: readonly EvidenceItem[] = [
    ["State", issue.evidence.state],
    ["Visual", issue.evidence.visual],
    ["Screenshot", issue.evidence.screenshot],
    ["Operation", issue.evidence.operation],
    ["Browser", issue.evidence.browser],
    ["Anomaly", issue.evidence.anomaly],
    ["Diff", issue.evidence.diff],
    ["Timeline", issue.evidence.timeline],
  ];
  const groups = new Map<EvidenceGroup, EvidenceItem[]>();
  for (const item of items) {
    const group = evidenceGroup(item[1]);
    groups.set(group, [...(groups.get(group) ?? []), item]);
  }
  return (
    <FeatureSection title="Evidence manifest">
      <div className="dai-standalone-evidence-groups">
        {(
          [
            "captured",
            "captured-empty",
            "limited",
            "unavailable",
            "error",
            "not-requested",
          ] as const
        ).map((group) => {
          const grouped = groups.get(group);
          if (grouped === undefined) return null;
          return (
            <section key={group}>
              <h4>{evidenceGroupLabel(group)}</h4>
              <ul>
                {grouped.map(([label, availability]) => (
                  <EvidenceRow availability={availability} key={label} label={label} />
                ))}
              </ul>
            </section>
          );
        })}
      </div>
      {props.mode === "retained" ? (
        <p>
          Retained screenshot references are recorded evidence. Bitmap retrieval is unavailable in
          this recovery interface.
        </p>
      ) : (
        <ScreenshotArtifact commands={props.commands} issue={issue} viewModel={props.viewModel} />
      )}
      {issue.evidence.limitations.length > 0 && (
        <ul className="dai-standalone-limitations">
          {issue.evidence.limitations.map((limitation) => (
            <li key={limitation.code}>{limitation.message}</li>
          ))}
        </ul>
      )}
    </FeatureSection>
  );
}

function EvidenceRow({
  availability,
  label,
}: {
  readonly availability: EvidenceAvailability | IssueTimelineEvidence;
  readonly label: string;
}) {
  let detail = "Not requested for this Issue";
  if (availability.status === "captured") {
    detail =
      availability.references.length === 0
        ? "No matching records"
        : `${availability.references.length} reference(s) / ${formatTimestamp(availability.capturedAt)}`;
  } else if (availability.status === "unavailable") detail = availability.reason;
  else if (availability.status === "error")
    detail = `${availability.code}: ${availability.message}`;
  return (
    <li>
      <span>
        <strong>{label}</strong>
        <small>{detail}</small>
        {availability.status === "captured" && (
          <>
            {(availability.partial || availability.truncated) && (
              <small>
                {availability.partial ? "Partial evidence. " : ""}
                {availability.truncated ? "Truncated evidence." : ""}
              </small>
            )}
            {availability.limitations.map((limitation) => (
              <small key={limitation.code}>{limitation.message}</small>
            ))}
          </>
        )}
      </span>
      <span data-evidence-status={evidenceGroup(availability)}>
        {evidenceGroupLabel(evidenceGroup(availability))}
      </span>
    </li>
  );
}

/**
 * @aiPurpose Load and render only an explicitly requested saved screenshot bitmap.
 * @aiUsage Compose in the selected Issue screenshot resource; scope validation remains mandatory.
 */
export function ScreenshotArtifact({
  commands,
  issue,
  viewModel,
}: {
  readonly commands: StandaloneIssuesCommands;
  readonly issue: IssueRecord;
  readonly viewModel: DevtoolsViewModel;
}) {
  const screenshot = issue.evidence.screenshot;
  if (screenshot.status !== "captured" || screenshot.references.length === 0) return null;
  const reference = screenshot.references[0];
  if (reference === undefined) return null;
  const resource = viewModel.issues.screenshot;
  if (resource.status === "idle" || resource.status === "disconnected") {
    return (
      <div>
        <p>Screenshot recorded · image not loaded</p>
        <Button onClick={() => commands.refreshIssueScreenshot(reference.id)}>
          <Image aria-hidden="true" size={16} /> Load screenshot bitmap
        </Button>
      </div>
    );
  }
  if (resource.status === "loading") return <p aria-live="polite">Loading screenshot bitmap.</p>;
  if (resource.status === "error")
    return (
      <div role="alert">
        <p>{resource.failure.message}</p>
        <Button onClick={() => commands.refreshIssueScreenshot(reference.id)}>Retry image</Button>
      </div>
    );
  const result = resource.data;
  if (
    result.issueId !== issue.id ||
    result.projectId !== issue.scope.projectId ||
    result.sessionId !== issue.scope.sessionId ||
    result.referenceId !== reference.id
  )
    return <p>Image omitted: different Issue scope.</p>;
  if (result.status !== "found")
    return (
      <p className="dai-standalone-warning" aria-live="polite">
        Screenshot {result.status}
        {result.status === "unavailable" ? `: ${result.reason}` : ""}.
      </p>
    );
  const bitmapKey = JSON.stringify([
    result.projectId,
    result.sessionId,
    result.issueId,
    result.referenceId,
    result.capturedAt,
  ]);
  return (
    <ScreenshotBitmap
      key={bitmapKey}
      result={result}
      onRetry={() => commands.refreshIssueScreenshot(reference.id)}
    />
  );
}

/** Decode failure belongs to this rendered artifact; request loading or locator replacement unmounts it. */
function ScreenshotBitmap({
  result,
  onRetry,
}: {
  readonly result: Extract<GetIssueScreenshotResult, { status: "found" }>;
  readonly onRetry: () => void;
}) {
  const [decodeFailed, setDecodeFailed] = useState(false);
  if (decodeFailed)
    return (
      <div role="alert">
        <p>
          Screenshot image could not be decoded. The recorded screenshot reference is unchanged.
        </p>
        <Button onClick={onRetry}>Retry image</Button>
      </div>
    );
  return (
    <figure className="dai-standalone-screenshot">
      <img
        alt="Issue screenshot"
        onError={() => setDecodeFailed(true)}
        height={result.height}
        src={`data:${result.mimeType};base64,${result.base64}`}
        width={result.width}
      />
      <figcaption>
        {result.width} x {result.height} / {result.mimeType}
      </figcaption>
    </figure>
  );
}

/**
 * @aiPurpose Render the bounded loaded trace with partial and truncation limitations.
 * @aiUsage Compose below selected Issue evidence with a correlated canonical trace.
 */
export function IssueTimeline({
  trace,
}: {
  readonly trace: Extract<GetIssueTraceResult, { status: "found" }>["trace"];
}) {
  const events = deduplicateTimelineEvents(trace.events);
  const browserIds = evidenceReferenceIds(trace.issue.evidence.browser);
  const timelineIds = evidenceReferenceIds(trace.issue.evidence.timeline);
  return (
    <FeatureSection title="Trace">
      <details className="dai-standalone-trace-disclosure">
        <summary>
          {events.length} unique event(s){trace.partial || trace.truncated ? " / partial" : ""}
        </summary>
        {events.length === 0 ? (
          <p data-evidence-status="captured-empty">Captured, no matching records.</p>
        ) : (
          <ol className="dai-standalone-issue-trace">
            {events.map((event) => {
              const facets = [
                browserIds.has(event.id) ? "Browser" : null,
                timelineIds.has(event.id) ? "Timeline" : null,
              ].filter((value): value is string => value !== null);
              return (
                <li key={event.id}>
                  <time>{formatTimestamp(event.occurredAt)}</time>
                  <div>
                    <strong>{event.summary}</strong>
                    <small>
                      {event.type} / {event.componentId ?? "session"}
                      {facets.length > 0 ? ` / ${facets.join(" + ")}` : ""}
                    </small>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </details>
      {trace.limitations.length > 0 && (
        <ul className="dai-standalone-limitations">
          {trace.limitations.map((limitation) => (
            <li key={limitation.code}>
              <code>{limitation.code}</code>: {limitation.message}
            </li>
          ))}
        </ul>
      )}
    </FeatureSection>
  );
}

function evidenceGroup(availability: EvidenceAvailability | IssueTimelineEvidence): EvidenceGroup {
  if (availability.status !== "captured") return availability.status;
  if (availability.partial || availability.truncated) return "limited";
  return availability.references.length === 0 ? "captured-empty" : "captured";
}

function evidenceGroupLabel(group: EvidenceGroup): string {
  if (group === "captured-empty") return "Captured, no records";
  if (group === "not-requested") return "Not requested for this Issue";
  return group[0]?.toUpperCase() + group.slice(1);
}

function deduplicateTimelineEvents(events: readonly TimelineEvent[]): readonly TimelineEvent[] {
  const seen = new Set<string>();
  return [...events]
    .sort((left, right) => left.occurredAt - right.occurredAt)
    .filter((event) => {
      if (seen.has(event.id)) return false;
      seen.add(event.id);
      return true;
    });
}

function evidenceReferenceIds(
  availability: EvidenceAvailability | IssueTimelineEvidence,
): ReadonlySet<string> {
  return availability.status === "captured"
    ? new Set(availability.references.map((reference) => reference.id))
    : new Set();
}
