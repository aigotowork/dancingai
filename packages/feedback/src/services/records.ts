/** @aiPurpose Coordinate Feedback record edits through borrowed storage and reference policies. */
import {applyCurrentPatch, checkCurrentRecord, currentBasisConflict, currentDocumentFingerprint, FeedbackAnnotationState} from "../model/model/index.js";
import type {CurrentDocumentReader, CurrentDocumentWriter, CurrentMetadata, CurrentPatch, CurrentWriteResult, JsonObject} from "../model/model/index.js";
import type {CurrentFeedbackQueries, CurrentFeedbackService} from "./contracts.js";
import type {FeedbackReferences} from './ports.js';
import {prepareReply} from './discussion.js';
import {writeAttempt} from './write-attempt.js';

/** @aiPurpose Compose record use cases from borrowed capabilities. @aiUsage Supply one storage authority to reader, writer, queries and references; serialize complete mutating use cases externally. This service owns no resources. */
export function composeFeedbackRecords(dependencies: {reader: CurrentDocumentReader; writer: CurrentDocumentWriter; queries: CurrentFeedbackQueries; references: FeedbackReferences}): CurrentFeedbackService {
  const {reader, writer, queries, references} = dependencies;
  async function edit(address: string, patch: CurrentPatch, schema?: CurrentMetadata["schema"]): Promise<CurrentWriteResult<{address: string}>> {
    const read = await reader.read(address);
    if (!read.ok) return {...read, effect: "none"};
    if (schema && read.value.metadata.schema !== schema) return {ok: false, effect: "none", error: {code: "invalid_input", address, message: `Expected ${schema}.`}};
    const preview = applyCurrentPatch(read.value, patch);
    if (!preview.ok) return {...preview, effect: "none"};
    const checked = checkCurrentRecord(preview.value);
    if (!checked.valid) return {ok: false, effect: "none", error: {code: "invalid_input", address, message: "The edited record is invalid.", diagnostics: checked.diagnostics}};
    return writeAttempt(address, () => writer.update(address, patch));
  }
  return {
    queries,
    async create(address, draft) {
      const document = {...draft, address}, checked = checkCurrentRecord(document);
      if (!checked.valid) return {ok: false, effect: "none", error: {code: "invalid_input", address, message: "The new record is invalid.", diagnostics: checked.diagnostics}};
      const prepared = await prepareReply(reader, writer, address, draft, references);
      if (!prepared.ok) return prepared;
      return writeAttempt(address, () => writer.create({...prepared.value, address, metadata: {...prepared.value.metadata, created_at: prepared.value.metadata.created_at ?? new Date().toISOString()} as JsonObject}));
    },
    edit,
    async setStatus(address, status, expected) {
      const original = await reader.read(address); if (!original.ok) return {...original, effect: 'none'};
      if (expected !== undefined && await currentDocumentFingerprint(original.value) !== expected)
        return {ok: false, effect: 'none', error: currentBasisConflict(address)};
      const checked = checkCurrentRecord(original.value);
      if (!checked.valid) return {ok: false, effect: 'none', error: {code: 'invalid_document', address, message: 'Expected a valid Annotation.', diagnostics: checked.diagnostics}};
      const metadata = checked.record.metadata;
      if (metadata.schema !== 'feedback-annotation') return {ok: false, effect: 'none', error: {code: 'invalid_input', address, message: 'Expected an Annotation.'}};
      const annotation = new FeedbackAnnotationState({...checked.record, metadata});
      const changed = annotation.setStatus({status, expectedRevision: annotation.revision});
      if (!changed.ok) return {...changed, effect: 'none'};
      if (expected !== undefined) {
        if (!writer.updateIf) return {ok: false, effect: 'none', error: {code: 'io_error', address, message: 'Conditional status writes are unavailable.'}};
        return writeAttempt(address, () => writer.updateIf!(address, {metadata: {set: {status: changed.value.status}}}, expected));
      }
      if (changed.value === annotation) return {ok: true, value: {address}};
      return writeAttempt(address, () => writer.update(address, {metadata: {set: {status: changed.value.status}}}));
    },
    setMembers: (address, members) => edit(address, {metadata: {set: {members}}}, "feedback-review"),
    remove: address => writeAttempt(address, () => writer.remove(address)),
  };
}
