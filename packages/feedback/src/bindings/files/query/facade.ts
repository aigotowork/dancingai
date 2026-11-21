/** @aiPurpose Map Feedback queries through a private view observer while borrowing operation-scoped version-bound direct reads. */
import {fileURLToPath} from "node:url";
import {isFeedbackAddress} from "../../../model/model/index.js";
import {loadDefinitions} from "@icomment/xschema";
import type {Diagnostic, Json, QueryBudgets, QueryError, RelationItem, PathSelection} from "@icomment/xschema";
import type {ContextSqlResult} from "@icomment/xschema/contexts";
import type {AnnotationMatch, CurrentFeedbackQueries, CurrentQueryObservation, CurrentQueryOptions, CurrentQueryResponse, CurrentQueryResult, CurrentRead, CurrentRecordSummary, CurrentSummarySelection, ResponseMatch} from "../../../services/contracts.js";
import type {PageAnchorSelection, SourceBuildSelection} from '../../../services/creation-contracts.js';
import {absorb, mapping, readRow, type Row} from "./read.js";
import {finish, relationValidity} from "../../../services/query-diagnostics.js";
import {checkedRelation} from "./diagnostics.js";
import type {CurrentDirectReader} from "../direct.js";
import {currentTargetDefinitions} from "./target-relations.js";
import {queryResultBudget} from "./result-budget.js";
import {summaryRow} from "./summary.js";

/** @aiPurpose Bind explicit scan authority and optional malformed-file naming policy. @aiUsage Known Feedback schemas are discoverable anywhere in scope before the business limit is applied. */
export type CurrentFileQueryInput = {
  workspace: string; selection: PathSelection; budgets?: QueryBudgets;
  isRecordPath?: (address: string) => boolean;
  /** SQL storage ownership selection; placement comes from the canonical workspace configuration. */
  storageSelection?: {directory: string; recursive?: boolean; pageAnchor?: PageAnchorSelection; sourceBuild?: SourceBuildSelection; locations: readonly {directory: string; filename_prefix: string}[]};
};

const error = (code: string, message: string, path?: string): QueryError => ({error: {code, message, ...(path ? {subject: {path}} : {})}});
const schemas = ["feedback-annotation", "feedback-response", "feedback-resource", "feedback-review"];
let requiredDefinitions: ReturnType<typeof currentTargetDefinitions> | undefined;

/** @aiPurpose Load the canonical Feedback schema and required-facts views for the maintained owner. @aiUsage Private to this package; there is no ordinary-query definition branch or alternate relation binding. */
export function currentFileDefinitions(): ReturnType<typeof currentTargetDefinitions> {
  return requiredDefinitions ??= currentTargetDefinitions(loadDefinitions([
    fileURLToPath(import.meta.resolve("../../../../current-schema/model/definitions.yaml")),
    fileURLToPath(new URL("./views.required.yaml", import.meta.url)),
  ], {defaults: false}), true);
}

/** @aiPurpose Borrow a named-view observer from the owning Node composition. @aiUsage Private SQL seam only; implementations retain public xschema binding and the supplied scope, and do not serve source bodies. */
export type CurrentViewObserver = (name: string, parameters: Record<string, Json>, selection: PathSelection, signal?: AbortSignal) => Promise<ObservedResponse>;
type ObservedResponse = (ContextSqlResult | QueryError) & {observation?: CurrentQueryObservation};

/** @aiPurpose Map maintained Feedback queries and borrow exact direct reads for one operation. @aiUsage Both ports are mandatory and remain owner-managed; no factory, scanning or ordinary-query fallback exists here. */
export function currentFileQueries(input: CurrentFileQueryInput, observeView: CurrentViewObserver, direct: CurrentDirectReader): CurrentFeedbackQueries {
  const selection = structuredClone(input.selection);
  const observations = new Map<string, Promise<ObservedResponse>>();
  const view = async (name: string, parameters: Record<string, Json>): Promise<ObservedResponse> => {
    const identity = JSON.stringify({name, parameters});
    let pending = observations.get(identity);
    if (!pending) {pending = observeView(name, parameters, selection); observations.set(identity, pending);}
    return structuredClone(await pending);
  };
  const acceptableAddress = (path: string, directory = false) => isFeedbackAddress(path) || directory && path === ".";
  function limit(value: CurrentQueryOptions | undefined): number | QueryError {
    const count = value?.limit ?? 50;
    return Number.isSafeInteger(count) && count > 0 ? count : error("invalid_request", "limit must be a positive safe integer.");
  }
  function result<T>(response: ObservedResponse): CurrentQueryResult<T> | QueryError {
    if ("error" in response) return response;
    const paths = new Set(response.items.flatMap(item => "values" in item && typeof item.values.path === "string" ? [item.values.path] : []));
    const relevant = (diagnostic: Diagnostic) => {
      const path = diagnostic.evidence && "source" in diagnostic.evidence ? diagnostic.evidence.source : diagnostic.subject?.path;
      return !path || paths.has(path) || input.isRecordPath?.(path) || diagnostic.message.includes("feedback-");
    };
    const coverage = structuredClone(response.coverage);
    return {items: [], coverage, diagnostics: 'inputQuality' in response ? [...response.diagnostics] : response.diagnostics.filter(relevant),
      ...('inputQuality' in response ? {inputQuality: {...response.inputQuality}} : {}),
      ...("provenance" in response ? {provenance: response.provenance} : {}), relations: {validity: "unchecked"},
      ...(response.observation ? {observations: [response.observation]} : {})};
  }
  const rows = (response: Exclude<ObservedResponse, QueryError>): Row[] => response.items.flatMap(item => "values" in item ? [item.values] : []);
  async function hydrate<T>(row: Row, answer: CurrentQueryResult<T>): Promise<CurrentRead> {
    const observed = await readRow(row, direct);
    answer.diagnostics.push(...observed.diagnostics);
    if (observed.coverage) absorb(answer, {coverage: observed.coverage, diagnostics: []});
    if (observed.read.state === "unavailable") {
      answer.coverage.complete = false;
      answer.coverage.omissions.push({reason: observed.read.reason, subject: {path: observed.read.address}});
    }
    return observed.read;
  }
  async function requireOwner(address: string, allowed: string[]): Promise<{row: Row; result: CurrentQueryResult<CurrentRead>} | QueryError> {
    if (!acceptableAddress(address)) return error("invalid_request", "Expected a normalized record address.", address);
    const answer = await direct.read(address);
    if ("error" in answer) return answer;
    const read = answer.items[0];
    if (!read) return error("incomplete_content", "The direct reader returned no owner record.", address);
    if (read.state === "unavailable") return error(read.reason, "The selected owner source is unavailable; use read for direct diagnostics.", address);
    if (read.state === "invalid") return error("invalid_document", "The selected owner record is invalid; use read for diagnostics.", address);
    if (!allowed.includes(read.record.metadata.schema)) return error("wrong_record_type", `Expected ${allowed.join(" or ")}.`, address);
    if (!read.fingerprint) return error("unversioned_source", "The owner has no source fingerprint for indexed relation checks.", address);
    return {row: {path: address, fingerprint: read.fingerprint}, result: answer};
  }
  function changedOwner<T>(answer: CurrentQueryResult<T>, row: Row, owner: Row): boolean {
    if (row.owner_fingerprint === owner.fingerprint) return false;
    answer.coverage.complete = false;
    answer.coverage.omissions.push({reason: "stale_observation", subject: {path: String(owner.path)}});
    answer.diagnostics.push({code: "stale_observation", message: "The owner changed between current observations; query again.", subject: {path: String(owner.path)}});
    return true;
  }
  async function summaries(selection: CurrentSummarySelection, value?: CurrentQueryOptions): Promise<CurrentQueryResponse<CurrentRecordSummary>> {
    if (!selection || typeof selection !== 'object' || Array.isArray(selection)) return error("invalid_request", "Expected a summary selection object.");
    const count = limit(value); if (typeof count !== "number") return count;
    let name: string, parameters: Record<string, Json>;
    if (selection.kind === 'records') {
      if (selection.schema !== undefined && !schemas.includes(selection.schema)) return error("invalid_request", "Unknown current record schema.");
      const selected = input.storageSelection;
      if (selected && (!acceptableAddress(selected.directory, true) || selected.directory.includes('#'))) return error("invalid_request", "Expected a normalized storage directory.");
      name = 'current-records';
      parameters = {address: '', schema: selection.schema ?? '', limit: selected ? count + 1 : count, directory: selected?.directory ?? '',
        recursive: selected?.recursive ? 1 : 0, locations: JSON.stringify(selected?.locations ?? []),
        ...(selected?.pageAnchor ? {page_url: selected.pageAnchor.pageUrl, server_id: selected.pageAnchor.serverId, space_id: selected.pageAnchor.spaceId} : {}),
        ...(selected?.sourceBuild ? {build_project: selected.sourceBuild.projectId, build_id: selected.sourceBuild.buildId,
          build_server_id: selected.sourceBuild.serverId, build_space_id: selected.sourceBuild.spaceId} : {})};
    } else if (selection.kind === 'annotations' && (selection.match === 'directory' || selection.match === 'subtree')) {
      if (typeof selection.directory !== 'string' || !acceptableAddress(selection.directory, true) || selection.directory.includes('#'))
        return error("invalid_request", "Expected a normalized ownership directory.");
      name = 'current-annotation-summaries'; parameters = {mode: selection.match, target: selection.directory, limit: count};
    } else if (selection.kind === 'annotations' && ['all', 'file', 'project', 'context'].includes(selection.match)) {
      const fileSelection = selection.match === 'file' || selection.match === 'context';
      if (fileSelection ? !('file' in selection) || typeof selection.file !== 'string' : 'file' in selection) return error("invalid_request", "Only file and context selections require a file path.");
      const target = fileSelection && 'file' in selection ? selection.file : selection.match === 'project' ? '.' : '';
      if (selection.match !== 'all' && !acceptableAddress(target, selection.match === 'project')) return error("invalid_request", "Expected a normalized target path.", target);
      name = 'current-annotation-summaries'; parameters = {mode: selection.match, target, limit: count};
    } else return error("invalid_request", "Unknown summary selection.");
    const response = await view(name, parameters), answer = result<CurrentRecordSummary>(response);
    if ("error" in response || "error" in answer) return "error" in answer ? answer : response as QueryError;
    answer.diagnostics = [...response.diagnostics];
    const selectedRows = rows(response);
    if (input.storageSelection && selectedRows.length > count) {
      answer.coverage.complete = false; answer.coverage.truncated = true;
      answer.coverage.omissions.push({reason: 'result_limit'});
    }
    const budget = queryResultBudget(answer, input.budgets?.max_result_bytes); if ("error" in budget) return budget;
    for (const row of input.storageSelection ? selectedRows.slice(0, count) : selectedRows) if (!budget.append(summaryRow(row, selection.kind === 'annotations', answer.diagnostics))) break;
    if (selection.kind === 'annotations') relationValidity(answer, answer.items.flatMap(item => item.target && item.target.resolution !== 'unchecked' ? [{resolution: item.target.resolution}] : []));
    return finish(answer);
  }
  async function annotations(mode: "file" | "project" | "context", target: string, value?: CurrentQueryOptions): Promise<CurrentQueryResponse<AnnotationMatch>> {
    const count = limit(value); if (typeof count !== "number") return count;
    if (!acceptableAddress(target, mode === "project")) return error("invalid_request", "Expected a normalized target path.", target);
    const response = await view("current-annotations", {mode, target, limit: count});
    const answer = result<AnnotationMatch>(response);
    if ("error" in response || "error" in answer) return "error" in answer ? answer : response as QueryError;
    const budget = queryResultBudget(answer, input.budgets?.max_result_bytes); if ("error" in budget) return budget;
    const edges: RelationItem[] = [];
    for (const row of rows(response)) {
      const edge = checkedRelation(row, answer.diagnostics);
      if (!budget.append({address: String(row.path), read: await hydrate(row, answer), applicability: row.applicability === "scope" ? "scope" : "direct", target: edge})) break;
      edges.push(edge);
    }
    relationValidity(answer, edges);
    return finish(answer);
  }
  async function responses(to: string, value?: CurrentQueryOptions & {includeMembers?: boolean}): Promise<CurrentQueryResponse<ResponseMatch>> {
    const count = limit(value); if (typeof count !== "number") return count;
    const owner = await requireOwner(to, value?.includeMembers ? ["feedback-review"] : ["feedback-annotation", "feedback-review", "feedback-response"]); if ("error" in owner) return owner;
    const response = await view("current-responses", {target: to, members: value?.includeMembers ? 1 : 0, limit: count});
    const answer = result<ResponseMatch>(response);
    if ("error" in response || "error" in answer) return "error" in answer ? answer : response as QueryError;
    absorb(answer, owner.result);
    const budget = queryResultBudget(answer, input.budgets?.max_result_bytes); if ("error" in budget) return budget;
    const edges: RelationItem[] = [], sequences = new Set<string>();
    for (const row of rows(response)) {
      if (changedOwner(answer, row, owner.row)) {if (!budget.append()) break; continue;}
      const edge = checkedRelation(row, answer.diagnostics);
      const read = await hydrate(row, answer);
      const metadata = mapping(row.metadata), sequence = metadata?.sequence;
      const sequenceKey = `${metadata?.thread ?? to}:${sequence}`;
      if (typeof sequence === "number" && sequences.has(sequenceKey)) answer.diagnostics.push({code: 'duplicate_sequence', message: 'Replies share a sequence; repair the original records.', subject: {path: String(row.path)}});
      if (!budget.append({address: String(row.path), read, replyTo: edge})) break;
      edges.push(edge);
      if (typeof sequence === 'number') sequences.add(sequenceKey);
    }
    relationValidity(answer, edges);
    return finish(answer);
  }
  const read: CurrentFeedbackQueries['read'] = (address, options) => direct.read(address, options);
  const reviewMembers: CurrentFeedbackQueries['reviewMembers'] = (address, options) => direct.reviewMembers(address, options);
  const discussion: CurrentFeedbackQueries['discussion'] = async (address, options) => {
    const [record, replies] = await Promise.all([read(address, options), responses(address, options)]);
    return {record, responses: replies};
  };
  return {read, discussion, summaries, forFile: (file, value) => annotations("file", file, value), forProject: value => annotations("project", ".", value), fileContext: (file, value) => annotations("context", file, value), reviewMembers, responses};
}
