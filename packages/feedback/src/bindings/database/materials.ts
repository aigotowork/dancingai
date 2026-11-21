/** @aiPurpose Follow explicit database record/blob materials while leaving physical sources and URI fetching to hosts. */
import {hashBytes} from '../../model/model/hash.js';
import type {CurrentDocument} from '../../model/model/index.js';
import type {CurrentMaterial, CurrentMaterials} from '../../services/creation-contracts.js';
import {directLinks, type DirectLink} from '../../services/relations.js';
import {DatabaseQueryRead, queryError, validAddress, type DatabaseFeedbackQueryInput} from './reading.js';

const encoder = new TextEncoder();
type MaterialLink = {owner: CurrentDocument; link: DirectLink};
function* links(owner: CurrentDocument): Generator<MaterialLink> {
  for (const link of directLinks(owner)) if (!['reply_to', 'thread'].includes(String(link.field[0]))) yield {owner, link};
}
/** @aiPurpose Read finite explicit materials from original stored values. @aiUsage Only Resource descriptors recurse; binary blobs remain available with a text diagnostic, URI is never fetched, and unavailable physical targets remain visible. */
export async function readDatabaseMaterials(input: DatabaseFeedbackQueryInput, maximum: number, address: string,
  options: {limit?: number; maxChars?: number} = {}): Promise<CurrentMaterials> {
  const limit = options.limit ?? 50, maxChars = options.maxChars ?? 12000;
  if (!validAddress(address) || ![limit, maxChars].every(value => Number.isSafeInteger(value) && value > 0)) {
    return {record: queryError('Expected a canonical address and positive safe limit/maxChars.'), items: [], complete: false};
  }
  const op = new DatabaseQueryRead<never>(input, maximum, `feedback:materials:${JSON.stringify(address)}`), read = await op.load(address);
  const record = {...structuredClone(op.answer), items: [read]}, answer: CurrentMaterials = {record, items: [], complete: read.state === 'valid'};
  if (read.state === 'unavailable') return answer;
  const document = read.state === 'valid' ? read.record : read.document;
  const pending = [links(document)], visited = new Set([address]), totalChars = 8 * 1024 * 1024;
  let chars = 0, resultBytes = 0;
  const excerpt = (material: CurrentMaterial, text: string) => {
    const available = Math.max(0, Math.min(maxChars, totalChars - chars));
    material.content = text.slice(0, available); chars += material.content.length;
    if (text.length > available) {
      material.diagnostics.push({code: 'truncated', message: 'Material text exceeds the excerpt or operation character bound.'}); answer.complete = false;
    }
  };
  for (let cursor = 0; cursor < pending.length; cursor++) for (const {owner, link} of pending[cursor]!) {
    if (answer.items.length >= Math.min(limit, maximum)) {
      answer.complete = false;
      answer.items.push({owner: owner.address, field: link.field.filter(value => typeof value === 'string').join('.'), ref: link.ref,
        state: 'unavailable', diagnostics: [{code: 'material_limit', message: 'Remaining explicit materials exceed the configured item bound.'}]});
      return answer;
    }
    const diagnosticStart = op.answer.diagnostics.length, checked = await op.relation(owner.address, link);
    const material: CurrentMaterial = {owner: owner.address, field: link.field.filter(value => typeof value === 'string').join('.'), ref: link.ref,
      ...(checked.address ? {address: checked.address} : {}), state: 'unavailable', diagnostics: op.answer.diagnostics.slice(diagnosticStart)};
    if (checked.relation.resolution === 'external') {material.state = 'external'; material.uri = link.ref;}
    else if (checked.read?.state === 'valid') {
      material.state = 'record'; excerpt(material, checked.read.record.content);
      if (material.content === checked.read.record.content) material.record = checked.read.record;
      if (checked.relation.resolution !== 'resolved') answer.complete = false;
      if (checked.read.record.metadata.schema === 'feedback-resource' && !visited.has(checked.read.record.address)) {
        visited.add(checked.read.record.address); pending.push(links(checked.read.record));
      }
    } else if (checked.bytes) {
      const metadata = owner.metadata, bytes = checked.bytes;
      const badLength = link.relation === 'feedback-resource.blob' && typeof metadata.byteLength === 'number' && metadata.byteLength !== bytes.byteLength;
      const badDigest = link.relation === 'feedback-resource.blob' && typeof metadata.digest === 'string'
        && metadata.digest !== await hashBytes(bytes);
      if (badLength || badDigest) {
        material.diagnostics.push({code: 'integrity_mismatch', message: 'Stored bytes do not match the Resource length or digest.'}); answer.complete = false;
      } else {
        material.state = 'blob';
        try {
          const text = new TextDecoder('utf-8', {fatal: true}).decode(bytes);
          if (text.includes('\0')) throw new Error('Binary content');
          excerpt(material, text);
        } catch {material.diagnostics.push({code: 'binary_material', message: 'Original bytes are available; no UTF-8 text excerpt is provided.'});}
      }
    } else if (checked.physical === 'directory') material.state = 'directory';
    else if (checked.physical === 'file' && checked.address) {
      if (!input.targets?.readText) {
        material.diagnostics.push({code: 'text_unavailable', message: 'The physical file was inspected, but no admitted text reader was supplied.'}); answer.complete = false;
      } else {
        const available = Math.max(0, Math.min(maxChars, totalChars - chars));
        if (!available) {
          material.diagnostics.push({code: 'truncated', message: 'Material text exceeds the operation character bound.'}); answer.complete = false;
        } else try {
          const text = await input.targets.readText(checked.address, available);
          if (!text.ok) {material.diagnostics.push({code: 'text_unavailable', message: text.reason}); answer.complete = false;}
          else {
            material.state = 'file'; excerpt(material, text.text);
            if (!text.complete) {material.diagnostics.push({code: 'truncated', message: 'The admitted source reader returned a bounded text excerpt.'}); answer.complete = false;}
          }
        } catch (error) {material.diagnostics.push({code: 'text_unavailable', message: String(error)}); answer.complete = false;}
      }
    } else {
      if (checked.read?.state === 'invalid') excerpt(material, checked.read.document.content);
      answer.complete = false;
    }
    resultBytes += encoder.encode(JSON.stringify(material)).byteLength;
    if (resultBytes > totalChars) {
      answer.items.push({owner: owner.address, field: material.field, ref: link.ref, state: 'unavailable',
        diagnostics: [{code: 'result_bytes', message: 'Remaining material content exceeds the operation result bound.'}]});
      answer.complete = false; return answer;
    }
    answer.items.push(material);
  }
  answer.complete &&= op.answer.coverage.complete;
  return answer;
}
