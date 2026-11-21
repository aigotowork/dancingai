import type {
  ComponentDetailLane,
  ComponentDetailResult,
  ComponentDomDetail,
} from "@dancingai/inspection-contracts/protocol";
import type { ReactAssociationPort } from "../../runtime/react/index.js";
import type { SerializedValue } from "@dancingai/inspection-contracts/values";
import { readElementContext, readElementFeedbackAnchor } from "@icomment/sources/browser/context";

const excluded =
  'script,style,noscript,template,input,textarea,select,[contenteditable]:not([contenteditable="false"])';
const compact = (text: string) => text.replace(/\s+/g, " ").trim().slice(0, 4000);

/** Request-time only. The caller fences the original session, Document and committed index. */
export function readComponentDetail(
  componentId: string,
  association: ReactAssociationPort,
  document: Document | undefined,
  current: () => void,
): ComponentDetailResult {
  current();
  let props: ComponentDetailLane<SerializedValue>;
  try {
    const result = association.readComponentProps?.(componentId);
    props =
      result?.status === "ok"
        ? { status: "found", value: result.value }
        : unavailable(result ? outcome(result) : "props-provider-unavailable");
  } catch {
    props = unavailable("props-read-failed");
  }
  current();
  let dom: ComponentDetailLane<ComponentDomDetail>;
  try {
    if (!document || !document.defaultView || document.defaultView.document !== document)
      throw new Error("original-document-unavailable");
    const roots: ComponentDomDetail["roots"] = [],
      gaps = new Set<string>([
        "DOM-derived semantics; not the native browser accessibility tree.",
        "Text excludes indexed child components, form/editor values and executable content; it does not prove visibility.",
      ]);
    let truncated = false,
      visited = 0,
      textLeft = 4000;
    const anchors: NonNullable<ComponentDomDetail['feedbackAnchor']>[] = [];
    const result = association.withComponentDomRoots(componentId, (root) => {
      current();
      if (root.ownerDocument !== document || !root.isConnected)
        throw new Error("original-component-document-changed");
      const anchor = readElementFeedbackAnchor(root, document);
      if (anchor) anchors.push(anchor);
      let text = "";
      let node: Node | null = root;
      while (node && textLeft > 0) {
        if (++visited > 1000) {
          truncated = true;
          break;
        }
        let descend = true;
        if (node.nodeType === 1) {
          const element = node as Element;
          if (element.closest(excluded)) descend = false;
          else {
            const owner = association.resolveComponentFromElement(element);
            if (owner.status !== "ok") throw new Error("component-dom-owner-unavailable");
            descend = owner.value.id === componentId;
          }
        } else if (node.nodeType === 3) {
          const value = `${text ? " " : ""}${node.nodeValue ?? ""}`;
          if (value.length > textLeft) truncated = true;
          text += value.slice(0, textLeft);
          textLeft -= Math.min(value.length, textLeft);
        }
        if (descend && node.firstChild) node = node.firstChild;
        else {
          while (node !== root && !node.nextSibling) node = node.parentNode!;
          node = node === root ? null : node.nextSibling;
        }
      }
      if (node) truncated = true;
      const facts: ComponentDomDetail["roots"][number] = {
        tag: root.localName.slice(0, 128),
        text: compact(text),
      };
      try {
        const context = readElementContext(root, { document, isPagePermitted: () => true });
        if (context.element.role) facts.role = context.element.role;
        if (context.element.name) facts.name = context.element.name;
        if (context.accessibility?.description)
          facts.description = context.accessibility.description;
        for (const gap of context.gaps)
          if (gap.startsWith("DOM accessibility:") && gaps.size < 32) gaps.add(gap.slice(0, 512));
      } catch {
        if (gaps.size < 32)
          gaps.add(
            "DOM semantics unavailable for this root; component-owned text remains independent.",
          );
      }
      roots.push(facts);
    });
    if (result.status === "ok") {
      truncated ||= result.value.truncated || [...gaps].some((gap) => gap.includes("truncated"));
      if (truncated && gaps.size < 32)
        gaps.add("Component DOM observation truncated at the root, traversal or text budget.");
      dom = { status: "found", value: { roots, truncated, gaps: [...gaps], ...(roots.length === 1 && anchors.length === 1 && !result.value.truncated ? {feedbackAnchor: anchors[0]} : {}) } };
    } else dom = unavailable(outcome(result));
  } catch {
    dom = unavailable("component-dom-read-failed");
  }
  current();
  return { kind: "detail", componentId, capturedAt: Date.now(), props, dom };
}

function unavailable(reason: string): { status: "unavailable"; reason: string } {
  return { status: "unavailable", reason: reason.slice(0, 256) };
}
function outcome(result: { status: string; reason?: string; detail?: string }): string {
  return `${result.status}${result.reason ? `/${result.reason}` : ""}${result.detail ? ` (${result.detail})` : ""}`;
}
