/** @aiPurpose Read explicit saved materials through the same bounded direct Storage operation as their owner. */
import {checkCurrentRecord, currentRecordLocation} from '../../model/model/index.js';
import type {CurrentDocument} from '../../model/model/index.js';
import type {CurrentDirectReader} from './direct.js';
import type {CurrentMaterials, CurrentMaterial} from '../../services/creation-contracts.js';
import {currentReference} from './references.js';
import {directLinks, type DirectLink} from './direct/relations.js';

type Link = {owner: string; link: DirectLink};
function* materials(document: CurrentDocument): Generator<Link> {
  for (const link of directLinks(document)) if (!['reply_to', 'thread'].includes(String(link.field[0]))) yield {owner: document.address, link};
}

/** @aiPurpose Follow finite authored references with the caller's original reader cache and policy. @aiUsage Only Resource descriptors recurse once; plain text uses Storage, URI is displayed without fetching, and invalid bodies retain diagnostics. */
export async function readCurrentMaterials(direct: CurrentDirectReader, address: string, options: {limit?: number; maxChars?: number} = {},
  bounds = {maxItems: 1000, maxChars: 8 * 1024 * 1024}): Promise<CurrentMaterials> {
  const limit = options.limit ?? 50, maxChars = options.maxChars ?? 12000;
  if (![limit, maxChars].every(value => Number.isSafeInteger(value) && value > 0)) {
    return {record: {error: {code: 'invalid_request', message: 'limit and maxChars must be positive safe integers.'}}, items: [], complete: false};
  }
  const record = await direct.hydrate(address), answer: CurrentMaterials = {record, items: [], complete: !('error' in record) && record.coverage.complete};
  if ('error' in record) return answer;
  const root = record.items[0];
  if (!root || root.state === 'unavailable') return {...answer, complete: false};
  answer.complete &&= root.state === 'valid';
  const maximum = Math.min(limit, bounds.maxItems), charLimit = Math.min(maxChars, bounds.maxChars);
  let chars = 0, resultBytes = 0;
  const pending: Iterator<Link>[] = [materials(root.state === 'valid' ? root.record : root.document)], visited = new Set<string>([address]);
  const fail = ({owner, link}: Link, code: string, message: string, resolved?: string): CurrentMaterial => ({owner, field: link.field.filter(value => typeof value === 'string').join('.'), ref: link.ref,
    ...(resolved ? {address: resolved} : {}), state: 'unavailable', diagnostics: [{code, message, subject: {path: resolved ?? owner}}]});
  function content(material: CurrentMaterial, text: string) {
    const available = Math.max(0, Math.min(charLimit, bounds.maxChars - chars));
    material.content = text.slice(0, available); chars += material.content.length;
    if (text.length > available) {
      material.diagnostics.push({code: 'truncated', message: 'Material text exceeds the requested excerpt or operation character limit.', subject: {path: material.address ?? material.owner}});
      answer.complete = false;
    }
  }
  function append(material: CurrentMaterial): boolean {
    const bytes = Buffer.byteLength(JSON.stringify(material));
    if (resultBytes + bytes > bounds.maxChars) {
      answer.items.push({owner: material.owner, field: material.field, ref: material.ref, address: material.address, state: 'unavailable',
        diagnostics: [{code: 'truncated', message: 'Material result exceeds the finite operation result-byte budget.'}]});
      answer.complete = false; return false;
    }
    resultBytes += bytes; answer.items.push(material); return true;
  }
  for (let cursor = 0; cursor < pending.length; cursor++) {
    const iterator = pending[cursor]!;
    for (let next = iterator.next(); !next.done; next = iterator.next()) {
      const item = next.value, {owner, link} = item;
      if (answer.items.length === maximum) {
        answer.items.push(fail(item, 'truncated', 'Material limit reached; remaining explicit references were not read.')); answer.complete = false; return answer;
      }
      const material: CurrentMaterial = {owner, field: link.field.filter(value => typeof value === 'string').join('.'), ref: link.ref, state: 'unavailable', diagnostics: []};
      if (link.invalid) {if (!append(fail(item, 'invalid_reference', 'Expected a reference string in this authored slot.'))) return answer; answer.complete = false; continue;}
      if (link.external) {if (!append({...material, state: 'external', uri: link.ref})) return answer; continue;}
      let resolved: string;
      try {resolved = currentReference(owner, link.ref, link.kind === 'directory');}
      catch (error) {if (!append(fail(item, 'invalid_reference', String(error)))) return answer; answer.complete = false; continue;}
      material.address = resolved;
      const location = currentRecordLocation(resolved);
      if (link.schemas || location.field.length) {
        const read = await direct.hydrate(resolved);
        if ('error' in read) {if (!append(fail(item, read.error.code, read.error.message, resolved))) return answer; answer.complete = false; continue;}
        material.coverage = read.coverage; material.diagnostics.push(...read.diagnostics);
        const value = read.items[0];
        if (value?.state === 'valid') {
          material.state = 'record'; content(material, value.record.content);
          if (material.content === value.record.content) material.record = value.record;
          if (link.schemas && !link.schemas.includes(value.record.metadata.schema)) {
            material.diagnostics.push({code: 'wrong_reference_schema', message: `Reference requires ${link.schemas.join(' or ')}.`, subject: {path: resolved}}); answer.complete = false;
          }
          if (!visited.has(resolved) && value.record.metadata.schema === 'feedback-resource') {visited.add(resolved); pending.push(materials(value.record));}
        } else if (value?.state === 'invalid') {content(material, value.document.content); answer.complete = false;}
        else answer.complete = false;
        answer.complete &&= read.coverage.complete; if (!append(material)) return answer; continue;
      }
      const stat = await direct.reader.inspect(location.file);
      if (!stat.ok) {
        const failed = fail(item, stat.error.diagnostics?.[0]?.code ?? stat.error.code, stat.error.message, resolved);
        if (!append(failed)) return answer; answer.complete = false; continue;
      }
      if (stat.value.kind === 'missing' || stat.value.kind !== link.kind) {
        if (!append(fail(item, stat.value.kind === 'missing' ? 'missing_material' : 'wrong_target_kind', `Expected an available ${link.kind}.`, resolved))) return answer; answer.complete = false; continue;
      }
      if (stat.value.kind === 'directory') material.state = 'directory';
      else {
        // An output may itself be a Resource descriptor. Decode through Storage,
        // while ordinary Markdown/YAML source outputs remain readable text.
        if (link.field[0] === 'outputs' && /\.(?:ya?ml|md|markdown)$/i.test(location.file)) {
          const observed = await direct.reader.observeRecord(resolved);
          if (observed.ok && ['feedback-annotation', 'feedback-review', 'feedback-resource', 'feedback-response'].includes(String(observed.value.document.metadata.schema))) {
            const checked = checkCurrentRecord(observed.value.document);
            material.diagnostics.push(...checked.diagnostics.map(value => ({code: value.code, message: value.message, subject: {path: value.address}})));
            if (checked.valid) {
              material.state = 'record'; content(material, checked.record.content);
              if (material.content === checked.record.content) material.record = checked.record;
              if (checked.record.metadata.schema === 'feedback-resource' && !visited.has(resolved)) {visited.add(resolved); pending.push(materials(checked.record));}
            } else {content(material, checked.document.content); answer.complete = false;}
            if (!append(material)) return answer;
            continue;
          }
        }
        const text = await direct.reader.readText(location.file);
        if (!text.ok) {if (!append(fail(item, text.error.diagnostics?.[0]?.code ?? text.error.code, text.error.message, resolved))) return answer; answer.complete = false; continue;}
        material.state = 'file'; content(material, text.value);
      }
      if (!append(material)) return answer;
    }
  }
  return answer;
}
