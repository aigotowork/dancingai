/** @aiPurpose Observe bounded original requirements and materials without acquiring resources or causing effects. */
import {checkCurrentRecord, isFeedbackAddress} from '../../model/model/index.js';
import type {CurrentDocument, CurrentFailure, CurrentResult} from '../../model/model/index.js';
import {CURRENT_DECISION_LIMITS, currentDecisionMaterialRefs, isCurrentDecisionBasis, readCurrentHandling, sameCurrentDecisionSource} from '../../model/model/decisions/index.js';
import type {CurrentDecisionBasis, CurrentDecisionMaterial} from '../../model/model/decisions/index.js';
import type {CurrentDecisionComparison, CurrentDecisionDependencies, CurrentDecisionSelection} from './contracts.js';

/** @aiPurpose Construct a local failure without adding receipt semantics. @aiUsage Internal to decisions composition. */
export const failure = (message: string, address?: string, code: CurrentFailure['code'] = 'invalid_input'): CurrentFailure => ({code, message, ...(address ? {address} : {})});

/** @aiPurpose Share basis observation and comparison between reads and explicit commands. @aiUsage Borrow fresh readers and resource access from the same admitted host scope. */
export function decisionBasis(deps: CurrentDecisionDependencies) {
  async function read(address: string): Promise<CurrentResult<CurrentDocument>> {
    try {return await deps.reader.read(address);} catch (error) {return {ok: false, error: failure(String(error), address, 'io_error')};}
  }
  async function material(ref: {owner: string; ref: string}): Promise<CurrentDecisionMaterial> {
    const value: CurrentDecisionMaterial = {...ref, content: {state: 'unavailable', error: failure('Material has not been read.')}};
    try {
      value.address = deps.reference(ref.owner, ref.ref);
      if (!isFeedbackAddress(value.address)) throw new Error('Material reference is not a workspace-relative address.');
      const record = await read(value.address);
      if (!record.ok) {value.content = {state: 'unavailable', error: record.error}; return value;}
      value.document = structuredClone(record.value);
      const content = await deps.readResource(value.address, {maxBytes: CURRENT_DECISION_LIMITS.materialBytes});
      if (!content.ok) {value.content = {state: 'unavailable', error: content.error}; return value;}
      if (!sameCurrentDecisionSource(record.value, content.value.resource.record)) {
        value.content = {state: 'unavailable', error: failure('Material descriptor changed while reading its content.', value.address)}; return value;
      }
      const observed = content.value;
      if (observed.state === 'external') value.content = {state: 'external', uri: observed.uri};
      else if (observed.resource.location.kind === 'blob' && typeof observed.key === 'string') {
        value.content = {state: 'verified', key: observed.key, digest: observed.digest, byteLength: observed.byteLength};
      } else if (observed.resource.location.kind === 'file' && typeof observed.file === 'string') {
        value.content = {state: 'verified', file: observed.file, digest: observed.digest, byteLength: observed.byteLength};
      } else value.content = {state: 'unavailable', error: failure('Material content does not match its file or blob location.', value.address, 'invalid_document')};
    } catch (error) {value.content = {state: 'unavailable', error: failure(String(error), value.address, 'io_error')};}
    return value;
  }
  async function observe(input: CurrentDecisionSelection): Promise<CurrentResult<CurrentDecisionBasis>> {
    try {
      const selection = structuredClone(input);
      if (!isFeedbackAddress(selection.feedback) || selection.processing !== undefined && !isFeedbackAddress(selection.processing) ||
        selection.materials !== undefined && (!Array.isArray(selection.materials) || !selection.materials.every(isFeedbackAddress) || new Set(selection.materials).size !== selection.materials.length)) return {ok: false, error: failure('Expected explicit feedback/processing and unique Resource addresses.')};
      const feedback = await read(selection.feedback); if (!feedback.ok) return feedback;
      if (!checkCurrentRecord(feedback.value).valid || feedback.value.metadata.schema !== 'feedback-annotation') return {ok: false, error: failure('Expected a valid Annotation.', selection.feedback, 'invalid_document')};
      const basis: CurrentDecisionBasis = {schema: 'feedback-decision-basis/1', observedAt: deps.now?.() ?? new Date().toISOString(), feedback: structuredClone(feedback.value),
        selectedMaterials: selection.materials ?? [], materials: [], coverage: {records: 'selected-and-declared-materials', attachmentBytes: 'not-retained', atomic: false}};
      if (selection.processing) {
        const source = await read(selection.processing); if (!source.ok) return source;
        const checked = readCurrentHandling(source.value);
        if (checked.kind !== 'handling' || checked.record.metadata.handling.kind !== 'processing' || checked.record.metadata.handling.basis.feedback.address !== selection.feedback) return {ok: false, error: failure('Expected an explicit processing statement for this feedback.', selection.processing, 'invalid_document')};
        basis.processing = structuredClone(source.value);
      }
      const refs = currentDecisionMaterialRefs(basis);
      if (refs.length > CURRENT_DECISION_LIMITS.materials) return {ok: false, error: failure('Decision basis exceeds the material limit.', selection.feedback)};
      for (const ref of refs) basis.materials.push(await material(ref));
      if (!isCurrentDecisionBasis(basis)) return {ok: false, error: failure('Decision basis is invalid or exceeds the retained content limit.', selection.feedback)};
      return {ok: true, value: basis};
    } catch (error) {return {ok: false, error: failure(String(error))};}
  }
  async function compare(input: CurrentDecisionBasis): Promise<CurrentResult<CurrentDecisionComparison>> {
    if (!isCurrentDecisionBasis(input)) return {ok: false, error: failure('Expected a valid bounded decision basis.')};
    const basis = structuredClone(input);
    const result: CurrentDecisionComparison = {unchanged: true, sources: [], materials: []};
    for (const [kind, prior] of [['feedback', basis.feedback], ['processing', basis.processing]] as const) {
      if (!prior) continue;
      const current = await read(prior.address);
      if (!current.ok) {result.sources.push({kind, address: prior.address, state: 'unavailable', error: current.error}); result.unchanged = false; continue;}
      const unchanged = sameCurrentDecisionSource(prior, current.value);
      const statusOnly = kind === 'feedback' && sameCurrentDecisionSource({...prior, metadata: {...prior.metadata, status: null}}, {...current.value, metadata: {...current.value.metadata, status: null}});
      result.sources.push({kind, address: prior.address, state: unchanged ? 'unchanged' : 'changed', ...(!unchanged ? {change: statusOnly ? 'status-only' : 'content'} as const : {}),
        ...(kind === 'feedback' && typeof current.value.metadata.status === 'string' ? {currentStatus: current.value.metadata.status} : {})});
      if (!unchanged) result.unchanged = false;
    }
    for (const prior of basis.materials) {
      const current = await material({owner: prior.owner, ref: prior.ref});
      const unchanged = sameMaterial(prior, current);
      result.materials.push({before: prior, current, unchanged});
      if (!unchanged) result.unchanged = false;
    }
    return {ok: true, value: result};
  }
  return {read, observe, compare};
}

function sameMaterial(left: CurrentDecisionMaterial, right: CurrentDecisionMaterial): boolean {
  if (left.address !== right.address || !!left.document !== !!right.document || left.document && right.document && !sameCurrentDecisionSource(left.document, right.document)) return false;
  const a = left.content, b = right.content;
  if (a.state === 'unavailable') return b.state === 'unavailable' && a.error.code === b.error.code;
  if (a.state === 'external') return b.state === 'external' && a.uri === b.uri;
  if (b.state !== 'verified' || a.digest !== b.digest || a.byteLength !== b.byteLength) return false;
  return 'file' in a ? 'file' in b && a.file === b.file : 'key' in b && a.key === b.key;
}
