/** @aiPurpose Format self-contained page context without storage, transport or clipboard effects. */
import type {ComponentSummary, IssueSeverity, ReferenceImageDraft, ReviewCapturePreview, ReviewSelectionEventPayload} from "@dancingai/inspection-contracts/protocol";

/** @aiPurpose Describe original user text and explicitly acquired evidence. @aiUsage Supply validated preview facts from the same selection; unavailableReason records an actual failed capture, not an unrequested one. */
export interface PageAgentContext {
  readonly page: {readonly url: string; readonly title: string};
  readonly annotation: string;
  readonly severity: IssueSeverity;
  readonly preparedAt: number;
  readonly selection?: ReviewSelectionEventPayload | null;
  /** Selected metadata, with its original lastSeenAt; not a new source-file read. */
  readonly component?: ComponentSummary | null;
  readonly preview?: ReviewCapturePreview;
  readonly references?: readonly Pick<ReferenceImageDraft, "name" | "mediaType" | "width" | "height">[];
  readonly unavailableReason?: string;
}

/** @aiPurpose Produce directly pasteable context for any Agent. @aiUsage No CLI/server access is assumed. Image bytes are excluded; attach downloaded originals separately. Each fact lane is bounded to 12,000 characters with explicit truncation. */
export function formatPageAgentContext(input: PageAgentContext): string {
  const lines = ["# Page issue context", "", "## User description", input.annotation || "(No description provided)", "", `Category: ${input.severity}`, `Page: ${input.page.title}`, `URL: ${input.page.url}`, `Prepared: ${time(input.preparedAt)}`, "", "## Selected object"];
  const component = input.component;
  if (component && input.selection?.target.type === "component" && input.selection.target.componentId === component.id) {
    const source = component.source;
    lines.push(`Component: ${component.displayName}`, source ? `Original source: ${source.file}:${source.line}${source.column === undefined ? "" : `:${source.column}`}` : "Source: not provided for this component.",
      `Component ID: ${component.id}`, `Use site ID: ${component.useSiteId}`, `Last observed: ${time(component.lastSeenAt)}`);
    if (component.locator) lines.push(`Locator: ${json(component.locator)}`);
  } else if (input.selection?.target.type === "component") lines.push("Component and source: no component data matched the selected ID.");
  lines.push(input.selection ? json(input.selection) : "No object selected.");
  const preview = input.preview;
  if (preview) {
    lines.push("", "## Original evidence", `Capture ID: ${preview.id}`, `Captured: ${time(preview.capturedAt)}`, `Scope: ${JSON.stringify(preview.scope)}`);
    for (const [lane, fact] of Object.entries(preview.facts)) {
      if (fact.status === "unavailable" && fact.reason === "not-requested" && !fact.coverage) continue;
      lines.push("", `### ${lane}`, fact.status === "captured" ? bounded(fact) : `Unavailable: ${fact.reason}`);
      if (fact.status === "unavailable" && fact.coverage) lines.push(bounded(fact.coverage));
    }
    if (preview.screenshots.length) lines.push("", "### Screenshots (attach originals separately)");
    for (const image of preview.screenshots) {
      if (image.status === "unavailable") lines.push(`${image.role}: unavailable (${image.reason}).`);
      else {
        const {base64: _bytes, ...metadata} = image;
        lines.push(json(metadata));
      }
    }
  } else if (input.unavailableReason) lines.push("", "## Original evidence", input.unavailableReason);
  if (input.references?.length) {
    lines.push("", "## Reference images (attach originals separately)");
    for (const image of input.references) lines.push(JSON.stringify(image));
  }
  return lines.join("\n");
}
function json(value: unknown): string {return JSON.stringify(value, null, 2);}
function time(value: number): string {return new Date(value).toISOString();}
function bounded(value: unknown): string {
  const text = json(value);
  return text.length <= 12_000 ? text : `${text.slice(0, 12_000)}\n[Copy limit: this item is truncated and is not complete JSON.]`;
}
