/** @aiPurpose Validate current record structure and body without filesystem access or history requirements. */
import {isJsonObject} from "../ids.js";
import {currentRecordLocation} from './address.js';
import type {JsonObject} from "../types.js";
import type {CurrentPatch, CurrentResult} from "./ports.js";
import type {CurrentDiagnostic, CurrentDocument, CurrentRecord, CurrentRecordCheck, FeedbackStatus, StatusGroup} from "./records.js";

const addressPattern = /^(?!\s)(?!.*\s$)(?!\.{1,2}(?:\/|#|$))[^/\\:#?\x00-\x1F\x7F]+(?:\/(?!\.{1,2}(?:\/|#|$))[^/\\:#?\x00-\x1F\x7F]+)*$/;
const refPattern = /^(?!\s)(?!.*\s$)(?:(?:\.\/|(?:\.\.\/)+)(?=$)|(?:\.\/|(?:\.\.\/)+)?(?!\.{1,2}(?:\/|#|$))[^/\\:#?\x00-\x1F\x7F]+(?:\/(?!\.{1,2}(?:\/|#|$))[^/\\:#?\x00-\x1F\x7F]+)*)$/;
const text = (value: unknown): value is string => typeof value === "string" && /\S/.test(value);

/** @aiPurpose Check the syntax of normalized record addresses. @aiUsage This pure check does not establish file existence, extension support or write access. */
export const isFeedbackAddress = (value: unknown): value is string => {
  if (typeof value !== 'string') return false;
  try {return addressPattern.test(currentRecordLocation(value).file);} catch {return false;}
};
/** @aiPurpose Check authored local reference syntax compatible with xschema paths. @aiUsage Context owns normalization, scope and actual resolution. */
export const isFeedbackRef = (value: unknown): value is string => {
  if (typeof value !== 'string') return false;
  try {return refPattern.test(currentRecordLocation(value).file);} catch {return false;}
};
/** @aiPurpose Interpret known status words without rewriting unknown vocabulary. @aiUsage No transition, actor or evidence requirement is inferred. */
export function classifyCurrentStatus(status: FeedbackStatus): StatusGroup {
  return status === "open" || status === "addressed" || status === "resolved" || status === "closed" ? status : "unclassified";
}

/** @aiPurpose Check the complete current record shape and logical body. @aiUsage Parse syntax first; check reference existence/types separately against current observations. */
/** Object identity is binding independent; file adapters retain the default path/ref policy. */
export type FeedbackIdentityPolicy = {address(value: unknown): boolean; reference(value: unknown): boolean};
export const logicalFeedbackIdentity: FeedbackIdentityPolicy = {
  address: value => typeof value === 'string' && /\S/.test(value) && !/[\x00-\x1f\x7f]/.test(value),
  reference: value => typeof value === 'string' && /\S/.test(value) && !/[\x00-\x1f\x7f]/.test(value),
};
export function checkCurrentRecord(document: CurrentDocument, identity: FeedbackIdentityPolicy = {address: isFeedbackAddress, reference: isFeedbackRef}): CurrentRecordCheck {
  const diagnostics: CurrentDiagnostic[] = [];
  const bad = (field: (string | number)[], message: string, code = "invalid_field") => diagnostics.push({code, message, address: document.address, field});
  const required = (value: unknown, field: (string | number)[], test: (value: unknown) => boolean, message: string) => {if (!test(value)) bad(field, message);};
  const strings = (value: unknown, field: string, test: (value: unknown) => boolean) => {
    if (!Array.isArray(value)) {bad([field], "Expected an array."); return;}
    const seen = new Set<string>();
    value.forEach((item: unknown, i: number) => {
      if (!test(item)) bad([field, i], "Expected a nonblank string with valid syntax.");
      else if (typeof item === "string") {if (seen.has(item)) bad([field, i], "Duplicate value.", "duplicate_reference"); seen.add(item);}
    });
  };
  if (!identity.address(document.address)) bad([], "Expected a normalized workspace-relative record file address.", "invalid_address");
  const m = document.metadata;
  if (!isJsonObject(m)) {
    bad([], "Expected JSON metadata object.", "invalid_metadata");
    return {valid: false, document, diagnostics};
  }
  if (Object.hasOwn(m, "content")) bad(["content"], "Content belongs only in the logical body.", "content_in_metadata");
  for (const key of ["description", "author", "role"]) if (Object.hasOwn(m, key)) required(m[key], [key], text, "Expected nonblank text.");
  if (m.created_at !== undefined && (typeof m.created_at !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(m.created_at) || !Number.isFinite(Date.parse(m.created_at)))) bad(['created_at'], 'Expected a UTC ISO timestamp.');
  for (const key of ['sequence', 'next_reply']) if (m[key] !== undefined && (!Number.isSafeInteger(m[key]) || Number(m[key]) < 1)) bad([key], 'Expected a positive safe integer.');
  if (m.thread !== undefined) required(m.thread, ['thread'], identity.reference, 'Expected a discussion root reference.');
  if (Object.hasOwn(m, "tags")) strings(m.tags, "tags", text);
  if (typeof document.content !== "string") bad(["content"], "Expected string content.", "invalid_content");
  if (m.schema === "feedback-annotation") {
    if (m.title !== undefined && (typeof m.title !== 'string' || !text(m.title) || [...m.title].length > 200)) bad(['title'], 'Expected a nonblank title of at most 200 Unicode code points.');
    required(m.status, ["status"], text, "Expected a nonblank status string.");
    if (Object.hasOwn(m, "priority") && (typeof m.priority !== "string" || !["low", "normal", "high"].includes(m.priority))) bad(["priority"], "Expected low, normal or high.");
    for (const key of ["related", "resources"]) if (Object.hasOwn(m, key)) strings(m[key], key, identity.reference);
    if (!isJsonObject(m.target)) bad(["target"], "Expected a target object.");
    else {
      const t = m.target;
      if (typeof t.kind !== "string" || !["file", "directory", "resource"].includes(t.kind)) bad(["target", "kind"], "Expected file, directory or resource.");
      required(t.ref, ["target", "ref"], value => t.kind === "directory" && value === "." || identity.reference(value), "Expected an authored local path reference, or . for the workspace directory.");
      for (const key of Object.keys(t)) if (!["kind", "ref", "selectors"].includes(key)) bad(["target", key], "Unknown target field.");
      if (Object.hasOwn(t, "selectors")) {
        if (t.kind === "directory") bad(["target", "selectors"], "Directory targets cannot carry text selectors.");
        if (!Array.isArray(t.selectors) || !t.selectors.length) bad(["target", "selectors"], "Expected a nonempty selector array.");
        else t.selectors.forEach((s, i) => {
          if (!isJsonObject(s)) {bad(["target", "selectors", i], "Expected text-quote selector."); return;}
          if (s.type !== "text-quote" || !text(s.exact)) bad(["target", "selectors", i], "Expected text-quote with nonblank exact text.");
          for (const key of ["prefix", "suffix"]) if (Object.hasOwn(s, key) && typeof s[key] !== "string") bad(["target", "selectors", i, key], "Expected string context.");
          for (const key of Object.keys(s)) if (!["type", "exact", "prefix", "suffix"].includes(key)) bad(["target", "selectors", i, key], "Unknown selector field.");
        });
      }
    }
  } else if (m.schema === "feedback-response") {
    required(m.reply_to, ["reply_to"], identity.reference, "Expected an authored local reply reference.");
    if (Object.hasOwn(m, "outputs")) strings(m.outputs, "outputs", identity.reference);
  } else if (m.schema === "feedback-review") strings(m.members, "members", identity.reference);
  else if (m.schema === "feedback-resource") {
    if (m.name !== undefined) required(m.name, ['name'], value => typeof value === 'string' && /\S/.test(value) && !/[\\/\x00-\x1f\x7f]/.test(value) && value !== '.' && value !== '..', 'Expected a display filename without path separators or controls.');
    if (m.mediaType !== undefined) required(m.mediaType, ['mediaType'], value => typeof value === 'string' && /^[a-zA-Z0-9!#$&^_.+-]+\/[a-zA-Z0-9!#$&^_.+-]+$/.test(value), 'Expected a media type without parameters.');
    if (m.byteLength !== undefined) required(m.byteLength, ['byteLength'], value => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0, 'Expected a nonnegative safe byte length.');
    if (m.digest !== undefined) required(m.digest, ['digest'], value => typeof value === 'string' && /^sha256:[a-f0-9]{64}$/.test(value), 'Expected a lowercase SHA-256 digest.');
    if (m.source !== undefined) required(m.source, ['source'], isJsonObject, 'Expected descriptive JSON source metadata.');
    const loc = m.location;
    if (!isJsonObject(loc)) bad(["location"], "Expected one file, blob or uri location.");
    else {
      const keys = Object.keys(loc);
      if (keys.length !== 1 || !["file", "blob", "uri"].includes(keys[0]!)) bad(["location"], "Expected exactly one file, blob or uri location.");
      else if (keys[0] === "file") required(loc.file, ["location", "file"], identity.reference, "Expected a local reference.");
      else if (keys[0] === "blob") required(loc.blob, ["location", "blob"], identity.reference, "Expected a storage byte key.");
      else required(loc.uri, ["location", "uri"], value => typeof value === "string" && /^[a-zA-Z][a-zA-Z0-9+.-]*:\S+$/.test(value), "Expected a nonempty URI.");
    }
  } else bad(["schema"], "Expected one of the four current Feedback schemas.", "unsupported_schema");
  const attachments = m.schema === 'feedback-annotation' ? m.resources : m.schema === 'feedback-response' ? m.outputs : undefined;
  if ((m.schema === "feedback-annotation" || m.schema === "feedback-response") && !text(document.content) && !(Array.isArray(attachments) && attachments.length > 0 && attachments.every(identity.reference))) bad(["content"], "Annotation and Response require text or at least one resource reference.", "empty_content");
  return diagnostics.length ? {valid: false, document, diagnostics} : {valid: true, record: document as CurrentRecord, diagnostics};
}

/** @aiPurpose Preview one top-level patch without losing unspecified fields. @aiUsage Storage applies the same field changes to its parsed source nodes; this pure preview does not write or validate relationships. */
export function applyCurrentPatch(document: CurrentDocument, patch: CurrentPatch): CurrentResult<CurrentDocument> {
  const fail = (message: string): CurrentResult<CurrentDocument> => ({ok: false, error: {code: "invalid_input", address: document.address, message}});
  if (!isJsonObject(patch) || Object.keys(patch).some(key => !["metadata", "content"].includes(key))) return fail("Expected a content/metadata patch.");
  if (patch.content !== undefined && typeof patch.content !== "string") return fail("Expected string content.");
  if (patch.metadata !== undefined && (!isJsonObject(patch.metadata) || Object.keys(patch.metadata).some(key => !["set", "remove"].includes(key)))) return fail("Expected top-level metadata set/remove.");
  const set = patch.metadata?.set ?? {}, remove = patch.metadata?.remove ?? [];
  if (!isJsonObject(set) || !Array.isArray(remove) || remove.some(key => typeof key !== "string")) return fail("Invalid metadata patch values.");
  if (remove.some(key => Object.hasOwn(set, key))) return fail("A field cannot be both set and removed.");
  if (Object.hasOwn(set, "content") || remove.includes("content")) return fail("Edit logical content, not metadata.content.");
  if (remove.includes("schema") || (Object.hasOwn(set, "schema") && set.schema !== document.metadata.schema)) return fail("A patch cannot change the record schema.");
  const metadata: Record<string, JsonObject[string]> = {...document.metadata};
  for (const key of remove) delete metadata[key];
  for (const [key, value] of Object.entries(set)) Object.defineProperty(metadata, key, {value, enumerable: true, configurable: true, writable: true});
  return {ok: true, value: {...document, metadata, content: patch.content ?? document.content}};
}
