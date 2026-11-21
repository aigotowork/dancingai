/** @aiPurpose Validate the fixed format before publishing values from untrusted JSON bytes. */
import {checkCurrentRecord} from '../../model/model/index.js';
import type {CurrentDocument} from '../../model/model/index.js';
import type {FixedFeedbackShare} from '../../model/model/sharing/index.js';

type ObjectValue = Record<string, unknown>;
const object = (value: unknown): value is ObjectValue => !!value && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === 'string';
const nonempty = (value: unknown): value is string => text(value) && !!value.trim();
const digest = (value: unknown) => text(value) && /^sha256:[a-f0-9]{64}$/.test(value);
const optional = (value: unknown, check = text) => value === undefined || check(value);
function document(value: unknown): value is CurrentDocument {return object(value) && nonempty(value.address) && object(value.metadata) && text(value.content);}
function read(value: unknown): boolean {
  if (!object(value)) return false;
  if (value.state === 'unavailable') return nonempty(value.address) && text(value.reason);
  if (!optional(value.fingerprint)) return false;
  if (value.state === 'invalid') return document(value.document);
  return value.state === 'valid' && document(value.record) && checkCurrentRecord(value.record).valid;
}
const list = (value: unknown, check: (entry: unknown, index: number) => boolean) => Array.isArray(value) && value.every(check);

export function isFixedFeedbackShare(value: unknown): value is FixedFeedbackShare {
  if (!object(value) || value.format !== 'feedback-share/1' || !nonempty(value.createdAt) || !Number.isFinite(Date.parse(value.createdAt))
    || !nonempty(value.title) || !nonempty(value.source) || !optional(value.author, nonempty) || !digest(value.version) || !object(value.content)) return false;
  const content = value.content, selection = content.selection;
  if (!object(selection) || !(selection.kind === 'review' ? nonempty(selection.address) : selection.kind === 'addresses' && list(selection.addresses, nonempty))) return false;
  if (selection.kind === 'review' && (!read(content.review) || !object(content.review) || content.review.state !== 'valid'
    || !document(content.review.record) || content.review.record.metadata.schema !== 'feedback-review')) return false;
  if (content.review !== undefined && !read(content.review)) return false;
  if (!list(content.members, (member, position) => object(member) && member.position === position && nonempty(member.ref) && optional(member.address, nonempty) && read(member.read))) return false;
  const refs = selection.kind === 'review' ? ((content.review as ObjectValue).record as CurrentDocument).metadata.members : selection.addresses;
  if (!Array.isArray(refs) || refs.length !== (content.members as unknown[]).length
    || !(content.members as ObjectValue[]).every((member, position) => member.ref === refs[position])) return false;
  if (!list(content.discussions, discussion => object(discussion) && nonempty(discussion.owner) && typeof discussion.complete === 'boolean'
    && object(discussion.evidence) && list(discussion.responses, read))) return false;
  if (!list(content.resources, resource => {
    if (!object(resource) || !nonempty(resource.owner) || !nonempty(resource.ref) || !optional(resource.address, nonempty) || !object(resource.content)) return false;
    if (resource.record !== undefined && !(document(resource.record) && checkCurrentRecord(resource.record).valid && resource.record.metadata.schema === 'feedback-resource')) return false;
    const bytes = resource.content;
    if (bytes.state === 'unavailable') return text(bytes.reason);
    if (!resource.record) return false;
    if (bytes.state === 'external') return nonempty(bytes.uri);
    return bytes.state === 'copied' && digest(bytes.asset) && bytes.asset === bytes.digest && Number.isSafeInteger(bytes.byteLength) && (bytes.byteLength as number) >= 0;
  })) return false;
  const coverage = content.coverage;
  if (object(coverage) && coverage.complete === true) {
    if (!(content.members as ObjectValue[]).every(member => {
      const value = member.read as ObjectValue;
      return value.state === 'valid' && (value.record as CurrentDocument).metadata.schema === 'feedback-annotation';
    }) || !(content.discussions as ObjectValue[]).every(discussion => discussion.complete === true)
      || !(content.resources as ObjectValue[]).every(resource => (resource.content as ObjectValue).state === 'copied')) return false;
  }
  return object(coverage) && coverage.observation === 'sequential' && coverage.targets === 'references-only' && typeof coverage.complete === 'boolean'
    && list(coverage.gaps, gap => object(gap) && ['member', 'discussion', 'resource', 'changed_source'].includes(String(gap.kind)) && nonempty(gap.address) && text(gap.reason))
    && coverage.complete === ((coverage.gaps as unknown[]).length === 0);
}
