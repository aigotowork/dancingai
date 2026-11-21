/** @aiPurpose Check versioned handling facts and compare observed logical content without inferring action success. */
import {isJsonObject} from '../../ids.js';
import {checkCurrentRecord, isFeedbackAddress, isFeedbackRef} from '../validation.js';
import type {CurrentDocument} from '../records.js';
import {CURRENT_DECISION_LIMITS} from './contracts.js';
import type {CurrentDecisionBasis, CurrentHandlingRead, CurrentHandlingRecord} from './contracts.js';

const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === 'string' && /\S/.test(value);
const timestamp = (value: unknown) => typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value) && Number.isFinite(Date.parse(value));
const failure = (value: unknown) => object(value) && ['invalid_input', 'not_found', 'already_exists', 'invalid_document', 'out_of_scope', 'io_error'].includes(String(value.code)) && text(value.message);
const document = (value: unknown): value is CurrentDocument => object(value) && isFeedbackAddress(value.address) && isJsonObject(value.metadata) && typeof value.content === 'string';
const size = (value: unknown, limit: number) => {try {return JSON.stringify(value).length <= limit;} catch {return false;}};

function validBasis(value: unknown, nested: boolean): value is CurrentDecisionBasis {
  if (!object(value) || value.schema !== 'feedback-decision-basis/1' || !timestamp(value.observedAt) || !size(value, CURRENT_DECISION_LIMITS.basisChars)) return false;
  if (!document(value.feedback) || !checkCurrentRecord(value.feedback).valid || value.feedback.metadata.schema !== 'feedback-annotation') return false;
  if (!Array.isArray(value.selectedMaterials) || value.selectedMaterials.length > CURRENT_DECISION_LIMITS.materials || !value.selectedMaterials.every(isFeedbackAddress) || new Set(value.selectedMaterials).size !== value.selectedMaterials.length) return false;
  if (!object(value.coverage) || value.coverage.records !== 'selected-and-declared-materials' || value.coverage.attachmentBytes !== 'not-retained' || value.coverage.atomic !== false) return false;
  if (value.processing !== undefined) {
    if (nested || !document(value.processing)) return false;
    const read = handling(value.processing, true);
    if (read.kind !== 'handling' || read.record.metadata.handling.kind !== 'processing' || read.record.metadata.handling.basis.feedback.address !== value.feedback.address) return false;
  }
  if (!Array.isArray(value.materials) || value.materials.length > CURRENT_DECISION_LIMITS.materials) return false;
  const seen = new Set<string>();
  for (const material of value.materials) {
    if (!object(material) || !isFeedbackAddress(material.owner) || !isFeedbackRef(material.ref) || !object(material.content)) return false;
    const key = JSON.stringify([material.owner, material.ref]);
    if (seen.has(key)) return false;
    seen.add(key);
    if (material.address !== undefined && !isFeedbackAddress(material.address)) return false;
    if (material.document !== undefined && (!document(material.document) || material.document.address !== material.address)) return false;
    const content = material.content;
    if (content.state === 'unavailable') {if (!failure(content.error)) return false;}
    else {
      if (!document(material.document) || !checkCurrentRecord(material.document).valid || material.document.metadata.schema !== 'feedback-resource') return false;
      if (content.state === 'verified') {
        const file = Object.hasOwn(content, 'file'), key = Object.hasOwn(content, 'key');
        const location = material.document.metadata.location;
        if (file === key || !isFeedbackAddress(file ? content.file : content.key) || !isJsonObject(location) || !Object.hasOwn(location, file ? 'file' : 'blob') ||
          typeof content.digest !== 'string' || !/^sha256:[a-f0-9]{64}$/.test(content.digest) || !Number.isSafeInteger(content.byteLength) || Number(content.byteLength) < 0) return false;
      } else if (content.state !== 'external' || !text(content.uri)) return false;
    }
  }
  const expected = currentDecisionMaterialRefs(value as CurrentDecisionBasis);
  if (expected.length !== seen.size || expected.some(item => !seen.has(JSON.stringify([item.owner, item.ref])))) return false;
  return true;
}

function handling(value: CurrentDocument, nested = false): CurrentHandlingRead {
  if (!Object.hasOwn(value.metadata, 'handling')) return {kind: 'ordinary', document: value};
  const invalid = (): CurrentHandlingRead => ({kind: 'invalid', document: value, reason: 'Invalid or unsupported handling record, basis, author or status intent.'});
  if (!size(value, CURRENT_DECISION_LIMITS.recordChars) || !checkCurrentRecord(value).valid || value.metadata.schema !== 'feedback-response' || !text(value.metadata.author) || !timestamp(value.metadata.created_at)) return invalid();
  const h = value.metadata.handling;
  if (!object(h) || h.schema !== 'feedback-handling/1' || !validBasis(h.basis, nested)) return invalid();
  if (value.address === h.basis.feedback.address || value.metadata.reply_to !== h.basis.feedback.address || value.metadata.thread !== h.basis.feedback.address) return invalid();
  if (h.kind === 'processing') {
    if (h.statusIntent !== 'addressed' || h.basis.processing !== undefined) return invalid();
  } else if (h.kind !== 'verification' || !text(value.content) ||
    !(h.choice === 'confirm' && h.statusIntent === 'resolved' && h.basis.processing || h.choice === 'reopen' && h.statusIntent === 'open')) return invalid();
  return {kind: 'handling', record: value as CurrentHandlingRecord};
}

/** @aiPurpose Validate a persisted or caller-supplied bounded basis. @aiUsage Validation establishes structural meaning only; admission also rereads original sources. */
export const isCurrentDecisionBasis = (value: unknown): value is CurrentDecisionBasis => validBasis(value, false);

/** @aiPurpose Interpret explicitly authored handling metadata. @aiUsage Ordinary reply/status files never manufacture processing or human history. */
export const readCurrentHandling = (value: CurrentDocument): CurrentHandlingRead => handling(value);

const canonical = (value: unknown): string => {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (object(value)) return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}';
  return JSON.stringify(value);
};

/** @aiPurpose Compare exact logical content independently of YAML formatting and key order. @aiUsage This is neither a byte fingerprint nor an action receipt; provider/source authority remains external. */
export function sameCurrentDecisionSource(left: CurrentDocument, right: CurrentDocument): boolean {return canonical(left) === canonical(right);}

/** @aiPurpose Offer only explicitly supported transitions without rewriting custom vocabulary. @aiUsage Confirm requires a processing basis at the service boundary; these options do not authorize a caller. */
export function currentDecisionActions(status: string): readonly ('report' | 'confirm' | 'reopen')[] {
  return status === 'open' ? ['report'] : status === 'addressed' ? ['report', 'confirm', 'reopen'] : status === 'resolved' || status === 'closed' ? ['reopen'] : [];
}

/** @aiPurpose Enumerate declared original/new material references and explicit extra selections once. @aiUsage This does not resolve references, discover other records or read bytes. */
export function currentDecisionMaterialRefs(basis: Pick<CurrentDecisionBasis, 'feedback' | 'processing' | 'selectedMaterials'>): {owner: string; ref: string}[] {
  const refs = [
    ...(basis.feedback.metadata.resources as string[] | undefined ?? []).map(ref => ({owner: basis.feedback.address, ref})),
    ...(basis.processing?.metadata.outputs as string[] | undefined ?? []).map(ref => ({owner: basis.processing!.address, ref})),
    ...basis.selectedMaterials.map(ref => ({owner: basis.feedback.address, ref})),
  ];
  return refs.filter((item, index) => refs.findIndex(other => other.owner === item.owner && other.ref === item.ref) === index);
}
