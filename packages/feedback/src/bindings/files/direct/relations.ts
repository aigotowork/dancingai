/** @aiPurpose Check only explicit outgoing references with one bounded direct-reader cache. */
import {currentRecordLocation} from '../../../model/model/index.js';
import type {CurrentDocument} from '../../../model/model/index.js';
import type {FileFeedbackReader} from '../../../storage/files/index.js';
import type {Diagnostic, RelationItem} from '@icomment/xschema';
import type {CurrentRead, CurrentQueryResult} from '../../../services/contracts.js';
import {currentReference} from '../references.js';

import {directLinks, type DirectLink} from '../../../services/relations.js';
export {directLinks, type DirectLink} from '../../../services/relations.js';

/** @aiPurpose Borrow only the direct observation ports needed for relation checks. @aiUsage Caller owns result evidence and the finite operation allowance. */
export type DirectRelationHost = {reader: FileFeedbackReader; load(address: string): Promise<CurrentRead>; diagnostics: Diagnostic[]; maximum: number;
  incomplete(address: string, reason: string): void};

/** @aiPurpose Resolve and validate one original relation with exact Storage calls. @aiUsage Local paths never fall back to discovery; unavailable reads and wrong schemas retain independent diagnostics. */
export async function checkDirectRelation(owner: string, link: DirectLink, host: DirectRelationHost): Promise<{relation: RelationItem; address?: string; read?: CurrentRead}> {
  const relation: RelationItem = {from: {path: owner}, relation: link.relation, to: {unresolved: link.ref}, resolution: 'invalid', depth: 1,
    evidence: {source: owner, raw: link.ref, field: link.field}};
  const bad = (code: string, message: string) => host.diagnostics.push({code, message, subject: {path: owner}, evidence: relation.evidence});
  if (link.invalid) {bad('invalid_reference', 'Expected a local reference string in this authored slot.'); return {relation};}
  if (link.external) {relation.to = {uri: link.ref}; relation.resolution = 'external'; return {relation};}
  let address: string;
  try {address = currentReference(owner, link.ref, link.kind === 'directory');}
  catch (error) {bad('invalid_reference', error instanceof Error ? error.message : 'Invalid local reference.'); return {relation};}
  relation.to = {path: address}; relation.attributes = {target_address: address};
  if (link.schemas) {
    const read = await host.load(address);
    if (read.state === 'unavailable') {
      relation.resolution = ['not_found', 'ENOENT', 'ENOTDIR', 'missing_subject', 'missing'].includes(read.reason) ? 'missing'
        : ['invalid_document', 'invalid_content', 'invalid_path'].includes(read.reason) ? 'invalid' : 'unscanned';
    } else if (read.state === 'invalid' || !link.schemas.includes(read.record.metadata.schema)) {
      bad('wrong_reference_schema', `Reference requires ${link.schemas.join(' or ')}.`);
    } else {relation.resolution = 'resolved'; relation.target_fingerprint = read.fingerprint;}
    return {relation, address, read};
  }
  const location = currentRecordLocation(address);
  if (location.field.length || !['file', 'directory'].includes(link.kind ?? '')) {
    bad('wrong_target_kind', 'A physical file or directory reference cannot select a logical record field.'); return {relation, address};
  }
  const observed = await host.reader.inspect(location.file);
  if (!observed.ok) {
    relation.resolution = observed.error.code === 'not_found' ? 'missing' : 'unscanned';
    const details = observed.error.diagnostics;
    if (details?.length) host.diagnostics.push(...details.map(value => ({code: value.code, message: value.message, subject: {path: value.address}})));
    else bad(observed.error.code, observed.error.message);
  } else if (observed.value.kind === 'missing') {relation.resolution = 'missing'; bad('missing_reference', 'The explicitly referenced path is missing.');}
  else if (observed.value.kind !== link.kind) bad('wrong_target_kind', `Reference requires a physical ${link.kind}.`);
  else relation.resolution = 'resolved';
  return {relation, address};
}

/** @aiPurpose Validate the requested outgoing surface and finite reply ancestry without reverse discovery. @aiUsage The body remains independently readable when references fail; this result makes no claim about incoming relations. */
export async function checkDirectOutgoing(document: CurrentDocument, host: DirectRelationHost, limit?: number): Promise<CurrentQueryResult<unknown>['relations']['validity']> {
  const maximum = Math.min(limit ?? host.maximum, host.maximum);
  let count = 0, invalid = false, incomplete = false;
  const seen = new Set<string>();
  const observe = async (owner: CurrentDocument, link: DirectLink) => {
    if (++count > maximum) {host.incomplete(document.address, 'relation_limit'); incomplete = true; return;}
    const checked = await checkDirectRelation(owner.address, link, host);
    if (typeof link.field[1] === 'number' && checked.address) {
      const key = JSON.stringify([owner.address, link.field[0], checked.address]);
      if (seen.has(key)) {
        checked.relation.resolution = 'invalid';
        host.diagnostics.push({code: 'duplicate_reference', message: 'Multiple authored slots reference the same normalized address.',
          subject: {path: owner.address}, evidence: checked.relation.evidence});
      }
      seen.add(key);
    }
    if (checked.relation.resolution === 'unscanned') incomplete = true;
    else if (!['resolved', 'external'].includes(checked.relation.resolution)) invalid = true;
    return checked;
  };
  for (const link of directLinks(document)) {if (!await observe(document, link)) break;}
  // Only the explicit parent chain needs traversal. Other checked links do not
  // authorize reading their entire connected graphs.
  if (document.metadata.schema === 'feedback-response' && !incomplete) {
    const seen = new Set<string>([document.address]), declared: string[] = [];
    let current = document;
    for (let depth = 0; current.metadata.schema === 'feedback-response'; depth++) {
      if (depth === 64) {host.incomplete(document.address, 'ancestry_depth'); incomplete = true; break;}
      try {if (typeof current.metadata.thread === 'string') declared.push(currentReference(current.address, current.metadata.thread));}
      catch {invalid = true;}
      const parent = directLinks(current).next().value;
      if (!parent) break;
      const checked = await observe(current, parent); if (!checked) break;
      if (!checked.address || checked.read?.state !== 'valid') break;
      if (seen.has(checked.address)) {
        host.diagnostics.push({code: 'reply_cycle', message: 'Explicit reply ancestry contains a cycle.', subject: {path: checked.address}}); invalid = true; break;
      }
      seen.add(checked.address); current = checked.read.record;
      if (current.metadata.schema !== 'feedback-response' && declared.some(address => address !== current.address)) {
        host.diagnostics.push({code: 'wrong_thread', message: 'Declared thread differs from the explicit parent root.', subject: {path: document.address}}); invalid = true;
      }
    }
  }
  return invalid ? 'invalid' : incomplete ? 'incomplete' : 'valid';
}
