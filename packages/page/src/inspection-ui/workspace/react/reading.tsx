/** @aiPurpose Present original Inspection reads with bounded summaries and host-selected task language. */
import {useInspectionText} from "./language.js";
import {
  Button,
  Sheet,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  TaskTransition,
} from "../../presentation/foundation/index.js";
import { type ReactNode, useState } from "react";
import type { LoadedIssueHandoff } from "../contracts.js";
import { type IssueFact, type IssueReadingView, projectIssueReading } from "../evidence-reading.js";
import { IssueTimeline } from "./evidence.js";
import { StandaloneIssueHandoff } from "./handoff.js";
import { formatTimestamp } from "./resource.js";

interface SourceSelection {
  readonly section: string;
  readonly pointer?: string;
  readonly trigger: HTMLElement;
}

/**
 * @aiPurpose Compose one saved Issue's facts, evidence resources, activity and source-return workflow.
 * @aiUsage Key by original project/runtime/Issue locator; provide only existing read controls and explicit bitmap UI.
 * @aiBehavior Tabs and source/copy are local reading state; they never collect evidence or infer current identity.
 */
export function IssueReadingWorkspace({
  input,
  readControl,
  screenshot,
}: {
  readonly input: LoadedIssueHandoff;
  readonly readControl?: ReactNode;
  readonly screenshot?: ReactNode;
}) {
  const text = useInspectionText();
  const view = projectIssueReading(input);
  const [tab, setTab] = useState("facts");
  const [source, setSource] = useState<SourceSelection | null>(null);
  const openSource = (section: string, trigger: HTMLElement, pointer?: string) =>
    setSource({ section, trigger, ...(pointer ? { pointer } : {}) });
  const gaps = view.coverage.filter(
    (item) =>
      item.status !== "captured" ||
      item.detail.includes("no associated") ||
      item.detail.includes("partial") ||
      item.detail.includes("truncated"),
  );
  return (
    <div className="dai-issue-reading">
      <div className="dai-standalone-feature-toolbar">
        <span>{text("Saved evidence \u00b7 current instance unverified")}</span>
        <StandaloneIssueHandoff input={input} />
      </div>
      <section aria-label={text("Evidence coverage")} className="dai-issue-coverage">
        {gaps.map((item) => (
          <span key={item.lane}>
            {text(item.lane)}:{" "}
            {item.status === "captured"
              ? item.detail.includes("no associated")
                ? text("no associated records")
                : text("partial")
              : text(item.status)}
          </span>
        ))}
        {view.limitations.length > 0 && (
          <span>
            {view.limitations.some((item) => item.startsWith("state#"))
              ? "State serialization limits · "
              : ""}
            {view.limitations.length} {text("limitations")}
          </span>
        )}
      </section>
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList aria-label={text("Issue resources")}>
          <TabsTrigger value="facts">{text("Facts")}</TabsTrigger>
          <TabsTrigger value="evidence">{text("Evidence")}</TabsTrigger>
          <TabsTrigger value="activity">{text("Activity")}</TabsTrigger>
        </TabsList>
        <TaskTransition motionKey={tab}>
          <TabsContent value="facts">
            <div className="dai-standalone-feature-toolbar">
              <span title={view.contextMessage}>
                {view.sections.length
                  ? `${view.sections.length} ${text("saved sections")}`
                  : text(view.contextMessage)}
              </span>
              {readControl}
            </div>
            {input.issue.evidence.state.status === "captured" && (
              <p className="dai-standalone-muted">
                {text("State captured")} · {formatTimestamp(input.issue.evidence.state.capturedAt)}
              </p>
            )}
            {view.stateMessage && <output>{text(view.stateMessage)}</output>}
            <FactTable
              facts={view.facts}
              onSource={(fact, trigger) => openSource("state", trigger, fact.pointer)}
            />
            {view.sections.some((section) => section.key === "state") && (
              <Button variant="quiet" onClick={(event) => openSource("state", event.currentTarget)}>
                {text("All named state / technical Hooks")}
              </Button>
            )}
            {view.moreNamedState && <p>{text("More values in raw State.")}</p>}
            <ReadingLimitations view={view} />
          </TabsContent>
          <TabsContent value="evidence">
            <EvidenceNavigator
              input={input}
              view={view}
              screenshot={screenshot}
              onSource={openSource}
            />
          </TabsContent>
          <TabsContent value="activity">
            <p>{text("Issue created")} · {formatTimestamp(input.issue.createdAt)}</p>
            {view.traceMatches ? (
              <IssueTimeline trace={input.trace} />
            ) : (
              <p>{text("Trace omitted: different revision or scope.")}</p>
            )}
          </TabsContent>
        </TaskTransition>
      </Tabs>
      <SourceDetailSheet view={view} selection={source} onClose={() => setSource(null)} />
    </div>
  );
}

function FactTable({
  facts,
  onSource,
}: {
  readonly facts: readonly IssueFact[];
  readonly onSource: (fact: IssueFact, trigger: HTMLElement) => void;
}) {
  const text = useInspectionText();
  if (!facts.length) return null;
  return (
    <table className="dai-issue-facts">
      <caption>{text("Named state at capture time")}</caption>
      <thead>
        <tr>
          <th>{text("Field")}</th>
          <th>{text("Recorded value")}</th>
          <th>{text("Source")}</th>
        </tr>
      </thead>
      <tbody>
        {facts.map((fact) => (
          <tr key={fact.pointer}>
            <th scope="row">{fact.label}</th>
            <td>
              <code>{fact.preview}</code>
            </td>
            <td>
              <Button
                variant="quiet"
                aria-label={`Source: ${fact.label}`}
                onClick={(event) => onSource(fact, event.currentTarget)}
              >
                {text("Source")}
              </Button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ReadingLimitations({ view }: { readonly view: IssueReadingView }) {
  const text = useInspectionText();
  if (!view.limitations.length) return null;
  return (
    <details className="dai-standalone-disclosure">
      <summary>{text("Limitations")} ({view.limitations.length})</summary>
      <ul>
        {view.limitations.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </details>
  );
}

function EvidenceNavigator({
  input,
  view,
  screenshot,
  onSource,
}: {
  readonly input: LoadedIssueHandoff;
  readonly view: IssueReadingView;
  readonly screenshot?: ReactNode;
  readonly onSource: (section: string, trigger: HTMLElement) => void;
}) {
  const text = useInspectionText();
  const [selected, setSelected] = useState("state");
  const lane = view.coverage.find((item) => item.lane === selected) ?? view.coverage[0];
  if (!lane) return null;
  const slot = input.issue.evidence[lane.lane];
  const sections = view.sections.filter(
    (section) => section.key === selected || section.key === `${selected}s`,
  );
  return (
    <div className="dai-standalone-feature-stack">
      <label className="dai-standalone-field">
        {text("Evidence category")}
        <select value={selected} onChange={(event) => setSelected(event.currentTarget.value)}>
          {view.coverage.map((item) => (
            <option key={item.lane} value={item.lane}>
              {text(item.lane)} · {text(item.status)}
            </option>
          ))}
        </select>
      </label>
      <div className="dai-issue-slot">
        <strong>
          {text(lane.lane)} · {text(lane.status)}
        </strong>
        <p>{lane.detail}</p>
        {slot.status === "captured" && (
          <>
            <ul>
              {slot.references.map((ref) => (
                <li key={ref.id}>
                  <code>{ref.id}</code>
                </li>
              ))}
            </ul>
            {slot.limitations.map((item) => (
              <p key={item.code}>
                {item.code}: {item.message}
              </p>
            ))}
          </>
        )}
        {sections.map((section) => (
          <Button key={section.key} onClick={(event) => onSource(section.key, event.currentTarget)}>
            Open {section.title} source{section.truncated ? " · truncated" : ""}
          </Button>
        ))}
        {!sections.length && <p>{text("Saved body not loaded for this category.")}</p>}
        {selected === "screenshot" &&
          (input.source === "retained" ? (
            <p>{text("Retained bitmap retrieval unavailable.")}</p>
          ) : (
            screenshot
          ))}
      </div>
      <details className="dai-standalone-disclosure">
        <summary>{text("All saved sections")} ({view.sections.length})</summary>
        <div className="dai-issue-source-list">
          {view.sections.map((section) => (
            <Button
              key={section.key}
              onClick={(event) => onSource(section.key, event.currentTarget)}
            >
              {section.title}
              {section.truncated ? " · truncated" : ""}
            </Button>
          ))}
        </div>
      </details>
      <ReadingLimitations view={view} />
    </div>
  );
}

function SourceDetailSheet({
  view,
  selection,
  onClose,
}: {
  readonly view: IssueReadingView;
  readonly selection: SourceSelection | null;
  readonly onClose: () => void;
}) {
  const text = useInspectionText();
  const section = view.sections.find((item) => item.key === selection?.section);
  const fact = view.facts.find(
    (item) => item.pointer === selection?.pointer && selection?.section === "state",
  );
  return (
    <Sheet
      open={selection !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={fact ? fact.label : (section?.title ?? "Saved source")}
      returnFocus={selection?.trigger ?? null}
      closeLabel={text("Return to Issue")}
    >
      {section ? (
        <>
          <p>
            <code>
              {section.key}#{fact?.pointer ?? ""}
            </code>
            {section.truncated ? " · producer truncated" : ""}
          </p>
          {fact ? (
            <>
              <p>
                Hook definition:{" "}
                {fact.source
                  ? `${fact.source.file}:${fact.source.line}:${fact.source.column ?? 0}`
                  : "not recorded"}
              </p>
              {fact.references.map((ref) => (
                <p key={ref}>
                  Reference: <code>{ref}</code>
                </p>
              ))}
              <label className="dai-issue-raw">
                {text("Recorded value")}
                <textarea aria-label={text("Recorded source value")} readOnly value={fact.raw} rows={4} />
              </label>
              <details>
                <summary>Complete {section.title} section</summary>
                <RawSection content={section.content} />
              </details>
            </>
          ) : (
            <RawSection content={section.content} />
          )}
        </>
      ) : (
        <p>{text("Matching source no longer loaded.")}</p>
      )}
    </Sheet>
  );
}
function RawSection({ content }: { readonly content: string }) {
  const text = useInspectionText();
  return (
    <textarea
      className="dai-issue-raw-text"
      aria-label={text("Exact saved section")}
      readOnly
      rows={16}
      value={content}
    />
  );
}
