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
  const lines = ["# 页面问题上下文", "", "## 用户描述", input.annotation || "（未填写描述）", "", `类别：${input.severity}`, `页面：${input.page.title}`, `URL：${input.page.url}`, `整理时间：${time(input.preparedAt)}`, "", "## 选中对象"];
  const component = input.component;
  if (component && input.selection?.target.type === "component" && input.selection.target.componentId === component.id) {
    const source = component.source;
    lines.push(`组件：${component.displayName}`, source ? `源码：${source.file}:${source.line}${source.column === undefined ? "" : `:${source.column}`}` : "源码：当前组件未提供位置。",
      `组件 ID：${component.id}`, `使用位置 ID：${component.useSiteId}`, `最后观察：${time(component.lastSeenAt)}`);
    if (component.locator) lines.push(`定位：${json(component.locator)}`);
  } else if (input.selection?.target.type === "component") lines.push("组件 / 源码：未取得与所选 ID 匹配的组件信息。");
  lines.push(input.selection ? json(input.selection) : "尚未选择对象。");
  const preview = input.preview;
  if (preview) {
    lines.push("", "## 原始现场", `采集 ID：${preview.id}`, `采集时间：${time(preview.capturedAt)}`, `范围：${JSON.stringify(preview.scope)}`);
    for (const [lane, fact] of Object.entries(preview.facts)) {
      if (fact.status === "unavailable" && fact.reason === "not-requested" && !fact.coverage) continue;
      lines.push("", `### ${lane}`, fact.status === "captured" ? bounded(fact) : `不可用：${fact.reason}`);
      if (fact.status === "unavailable" && fact.coverage) lines.push(bounded(fact.coverage));
    }
    if (preview.screenshots.length) lines.push("", "### 截图（单独附加图片）");
    for (const image of preview.screenshots) {
      if (image.status === "unavailable") lines.push(`${image.role}：不可用（${image.reason}）。`);
      else {
        const {base64: _bytes, ...metadata} = image;
        lines.push(json(metadata));
      }
    }
  } else if (input.unavailableReason) lines.push("", "## 原始现场", input.unavailableReason);
  if (input.references?.length) {
    lines.push("", "## 参考图（单独附加图片）");
    for (const image of input.references) lines.push(JSON.stringify(image));
  }
  return lines.join("\n");
}
function json(value: unknown): string {return JSON.stringify(value, null, 2);}
function time(value: number): string {return new Date(value).toISOString();}
function bounded(value: unknown): string {
  const text = json(value);
  return text.length <= 12_000 ? text : `${text.slice(0, 12_000)}\n[复制长度限制：此项已截断，后续内容未包含；不是完整 JSON。]`;
}
