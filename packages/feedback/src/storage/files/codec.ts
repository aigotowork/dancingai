/** @aiPurpose Map editable YAML/front matter to current documents while retaining untouched source content and comments. */
import {posix} from "node:path";
import {isDeepStrictEqual} from "node:util";
import {Document, isMap, isScalar, parseDocument, visit} from "yaml";
import {applyCurrentPatch} from "../../model/model/index.js";
import type {CurrentDocument, CurrentPatch, JsonObject, JsonValue} from "../../model/model/index.js";
import {FileFeedbackError} from "./contracts.js";

type YamlDocument = ReturnType<typeof parseDocument>;
type Parsed = {document: CurrentDocument; yaml: YamlDocument; source: string; markdown: boolean; opening: string; closing: string; bom: string; newline: string; aliased: boolean};
const invalid = (message: string, path?: string, code = "invalid_document") => new FileFeedbackError(code, message, path);

function jsonValue(value: unknown, active = new Set<object>(), depth = 0): JsonValue {
  if (depth > 100) throw invalid("YAML nesting exceeds 100 levels.");
  if (typeof value === "bigint") {
    if (value < -9007199254740991n || value > 9007199254740991n) throw invalid("Integer exceeds the safe JSON range.");
    return Number(value);
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value) || Number.isInteger(value) && !Number.isSafeInteger(value)) throw invalid("Expected a finite, JSON-safe number.");
    return value;
  }
  if (value === null || typeof value === "boolean" || typeof value === "string") return value;
  if (typeof value !== "object" || active.has(value)) throw invalid("Expected acyclic JSON-safe YAML values.");
  active.add(value);
  let result: JsonValue;
  if (Array.isArray(value)) result = value.map(item => jsonValue(item, active, depth + 1));
  else if (value instanceof Map) result = Object.fromEntries([...value].map(([key, item]) => {
    if (typeof key !== "string") throw invalid("Mapping keys must be strings.");
    return [key, jsonValue(item, active, depth + 1)];
  }));
  else if (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null) result = Object.fromEntries(Object.entries(value).map(([key, item]) => [key, jsonValue(item, active, depth + 1)]));
  else throw invalid("Expected JSON-safe YAML values.");
  active.delete(value);
  return result;
}
function mapping(value: JsonValue): JsonObject {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw invalid("Metadata must be a mapping.");
  return value as JsonObject;
}
/** @aiPurpose Share strict YAML AST parsing with configuration editing. @aiUsage Internal editors retain nodes and reject aliased structural changes. */
export function yaml(source: string): {document: YamlDocument; value: JsonObject; aliased: boolean} {
  const document = parseDocument(source, {version: "1.2", uniqueKeys: true, intAsBigInt: true, keepSourceTokens: true});
  if (document.errors.length || document.warnings.length) throw invalid([...document.errors, ...document.warnings].map(issue => issue.message).join("; "));
  if (!isMap(document.contents)) throw invalid("Metadata must be a mapping.");
  let aliased = false;
  visit(document, {Alias() {aliased = true;}, Node(_key, node) {if ("anchor" in node && node.anchor) aliased = true;}});
  try {return {document, value: mapping(jsonValue(document.toJS({mapAsMap: true, maxAliasCount: 100}))), aliased};}
  catch (error) {throw invalid(error instanceof Error ? error.message : "Cannot read YAML values.");}
}

/** @aiPurpose Parse a plain YAML mapping for workspace configuration. @aiUsage Duplicate keys, unsafe values and unknown tags fail rather than being coerced. */
export function parseFileFeedbackYaml(source: string): JsonObject {return yaml(source).value;}

/** @aiPurpose Parse one exact source without trimming or rewriting its body. @aiUsage Markdown content in front matter is an explicit conflict; unknown schemas remain documents. */
export function parseCurrentFile(address: string, source: string): Parsed {
  const markdown = [".md", ".markdown"].includes(posix.extname(address).toLowerCase());
  const bom = source.startsWith("\uFEFF") ? "\uFEFF" : "";
  let opening = "", closing = "", metadataSource = source.slice(bom.length), content = "";
  if (markdown) {
    const start = /^---[ \t]*\r?\n/.exec(metadataSource);
    if (!start) throw invalid("Markdown requires YAML front matter starting on its first line.", address);
    opening = bom + start[0];
    const rest = metadataSource.slice(start[0].length);
    const end = /^---[ \t]*(?:\r?\n|$)/m.exec(rest);
    if (!end) throw invalid("Markdown front matter requires a closing --- line.", address);
    closing = end[0]; metadataSource = rest.slice(0, end.index); content = rest.slice(end.index + closing.length);
  }
  const parsed = yaml(metadataSource), metadata = {...parsed.value};
  if (markdown && Object.hasOwn(metadata, "content")) throw invalid("Markdown body and metadata.content cannot both own content.", address, "content_in_metadata");
  if (!markdown) {
    if (Object.hasOwn(metadata, "content") && typeof metadata.content !== "string") throw invalid("YAML content must be a string.", address, "invalid_content");
    content = typeof metadata.content === "string" ? metadata.content : "";
    delete metadata.content;
  }
  return {document: {address, metadata, content}, yaml: parsed.document, source, markdown, opening, closing, bom,
    newline: metadataSource.includes("\r\n") || opening.endsWith("\r\n") ? "\r\n" : "\n", aliased: parsed.aliased};
}

/** @aiPurpose Serialize a new logical document using the selected address carrier. @aiUsage Content is supplied exactly once; this does not establish domain relationship validity. */
export function createCurrentFile(document: CurrentDocument): string {
  const metadata = mapping(jsonValue(document.metadata));
  if (Object.hasOwn(metadata, "content") || typeof document.content !== "string") throw invalid("Supply string content separately from metadata.", document.address, "invalid_input");
  const markdown = [".md", ".markdown"].includes(posix.extname(document.address).toLowerCase());
  const serialized = new Document(markdown || metadata.schema === "feedback-collection" ? metadata : {...metadata, content: document.content}, {aliasDuplicateObjects: false}).toString({lineWidth: 0});
  return markdown ? `---\n${serialized}---\n${document.content}` : serialized;
}

function setValue(document: YamlDocument, key: string, value: JsonValue): void {
  const previous = document.get(key, true);
  if (isScalar(previous) && (value === null || typeof value !== "object")) {previous.value = value; return;}
  const next = document.createNode(value, {aliasDuplicateObjects: false});
  if (previous && typeof previous === "object") {
    next.comment = previous.comment;
    next.commentBefore = previous.commentBefore;
    next.spaceBefore = previous.spaceBefore;
  }
  document.set(key, next);
}

/** @aiPurpose Apply one Core patch to original source nodes. @aiUsage Unchanged content is byte-preserved; alias/anchor edits fail without replacing the file. */
export function updateCurrentFile(parsed: Parsed, patch: CurrentPatch): string {
  const applied = applyCurrentPatch(parsed.document, patch);
  if (!applied.ok) throw invalid(applied.error.message, parsed.document.address, "invalid_input");
  mapping(jsonValue(applied.value.metadata));
  if (isDeepStrictEqual(parsed.document, applied.value)) return parsed.source;
  if (parsed.aliased) throw invalid("Structured updates of YAML aliases/anchors are unsupported; edit the original file directly.", parsed.document.address, "unsupported_yaml_edit");
  const metadataChanged = !isDeepStrictEqual(parsed.document.metadata, applied.value.metadata);
  const closingSeparator = parsed.markdown && applied.value.content && !parsed.closing.endsWith("\n") ? parsed.newline : "";
  if (parsed.markdown && !metadataChanged) return parsed.source.slice(0, parsed.source.length - parsed.document.content.length) + closingSeparator + applied.value.content;
  for (const key of patch.metadata?.remove ?? []) parsed.yaml.delete(key);
  for (const [key, value] of Object.entries(patch.metadata?.set ?? {})) setValue(parsed.yaml, key, value);
  if (!parsed.markdown && patch.content !== undefined) setValue(parsed.yaml, "content", patch.content);
  const metadataText = parsed.yaml.toString({lineWidth: 0}).replace(/\r?\n/g, parsed.newline);
  return parsed.markdown ? parsed.opening + metadataText + parsed.closing + closingSeparator + applied.value.content : parsed.bom + metadataText;
}
