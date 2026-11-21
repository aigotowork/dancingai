/** @aiPurpose Interpret Feedback relationship types using observed xschema facts and original evidence. */
import type {Diagnostic, RelationItem} from "@icomment/xschema";
import type {AnnotationTarget} from "../../../services/contracts.js";
import {mapping, type Row} from "./read.js";

/** @aiPurpose Retain a relation occurrence while adding Feedback-specific target validation. @aiUsage Generic resolution does not establish file/directory kind or Annotation/Review union constraints. */
export function checkedRelation(row: Row, diagnostics: Diagnostic[]): RelationItem {
  const relation = {...mapping(row.edge), depth: 1} as RelationItem;
  if (relation.resolution !== "resolved") return relation;
  const source = mapping(row.metadata), target = mapping(row.target_metadata);
  const expected = relation.relation === "feedback-annotation.target" ? mapping(source?.target)?.kind
    : ["feedback-response.output", "feedback-resource.file"].includes(relation.relation) ? "file" : undefined;
  let wrong: string | undefined;
  if (relation.relation === "feedback-annotation.target" && (typeof expected !== "string" || !["file", "directory", "resource"].includes(expected))) wrong = "Annotation target requires a declared file, directory or resource kind.";
  if (expected === "file" || expected === "directory") {
    if (row.target_kind !== expected) wrong = `Target must be a physical ${expected}.`;
  } else if (expected === "resource") {
    if (row.target_kind !== "file" || target?.schema !== "feedback-resource" || row.target_model !== "supported") wrong = "Target must be a valid feedback-resource record.";
  }
  const required = relation.relation === "feedback-response.reply-to" ? ["feedback-annotation", "feedback-review", "feedback-response"]
    : ["feedback-review.member", "feedback-annotation.related"].includes(relation.relation) ? ["feedback-annotation"]
      : relation.relation === "feedback-annotation.resource" ? ["feedback-resource"] : undefined;
  if (required && (row.target_kind !== "file" || typeof target?.schema !== "string" || !required.includes(target.schema) || row.target_model !== "supported")) wrong = `Reference requires ${required.join(" or ")}.`;
  if (wrong) {
    relation.resolution = "invalid";
    diagnostics.push({code: required || expected === "resource" ? "wrong_reference_schema" : "wrong_target_kind", message: wrong, subject: relation.from, evidence: relation.evidence});
  }
  return relation;
}

/** @aiPurpose Preserve every annotation while exposing only actually resolved target addresses as available. @aiUsage Missing declaration, wrong kind and unresolved paths never become a host-parsed fallback target. */
export function annotationTarget(row: Row, diagnostics: Diagnostic[]): AnnotationTarget {
  const declaration = mapping(mapping(row.metadata)?.target);
  const kind = declaration?.kind === "file" || declaration?.kind === "directory" || declaration?.kind === "resource" ? declaration.kind : undefined;
  const ref = typeof declaration?.ref === "string" ? declaration.ref : undefined;
  if (!mapping(row.edge)) {
    diagnostics.push({code: "invalid_annotation_target", message: "Annotation has no usable target declaration.", subject: {path: String(row.path)}});
    return {resolution: "invalid", ...(kind ? {kind} : {}), ...(ref !== undefined ? {ref} : {})};
  }
  const relation = checkedRelation(row, diagnostics);
  const address = typeof relation.attributes?.target_address === "string" ? relation.attributes.target_address : "path" in relation.to ? relation.to.path : undefined;
  if (relation.resolution === "resolved" && kind && ref !== undefined && address !== undefined) return {resolution: "resolved", kind, ref, address, relation};
  return {resolution: relation.resolution === "resolved" ? "invalid" : relation.resolution,
    ...(kind ? {kind} : {}), ...(ref !== undefined ? {ref} : {}), ...(address !== undefined ? {address} : {}), relation};
}
