/** @aiPurpose Preserve common query completeness, relation validity and distinct diagnostics across storage bindings. */
import type {RelationItem} from "@icomment/xschema";
import type {CurrentQueryResult} from "./contracts.js";

/** @aiPurpose Summarize only the checked relation surface. @aiUsage Known invalid edges and incomplete observation are independent from record list completeness. */
export function relationValidity<T>(result: CurrentQueryResult<T>, relations: Pick<RelationItem, "resolution">[]): void {
  result.relations.validity = relations.some(r => ["missing", "invalid", "conflict", "unsupported"].includes(r.resolution)) ? "invalid"
    : !result.coverage.complete || relations.some(r => r.resolution === "unscanned") ? "incomplete" : "valid";
}

/** @aiPurpose Deduplicate diagnostics and omissions from composed public reads. @aiUsage Keep all distinct original evidence and do not discard completeness limits. */
export function finish<T>(result: CurrentQueryResult<T>): CurrentQueryResult<T> {
  result.diagnostics = [...new Map(result.diagnostics.map(item => [JSON.stringify(item), item])).values()];
  result.coverage.omissions = [...new Map(result.coverage.omissions.map(item => [JSON.stringify(item), item])).values()];
  return result;
}
