/** @aiPurpose Edit keyed YAML records while retaining sibling nodes and the original Markdown body. */
import {isMap} from 'yaml';
import {applyCurrentPatch, currentEmbeddedMetadata, currentRecordLocation} from '../../model/model/index.js';
import type {CurrentDocument, CurrentPatch, JsonObject, JsonValue} from '../../model/model/index.js';
import {FileFeedbackError} from './contracts.js';
import {parseCurrentFile} from './codec.js';
import {nextComment} from './collection.js';

type Parsed = ReturnType<typeof parseCurrentFile>;
const fail = (code: string, address: string, message: string): never => {throw new FileFeedbackError(code, message, address);};
function object(value: unknown, address: string): JsonObject {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fail('invalid_document', address, 'Expected a keyed record mapping.');
  return value as JsonObject;
}
/** @aiPurpose Read one embedded logical record from a parsed carrier. @aiUsage Missing keys are not empty records; replies inherit their owner only when reply_to is omitted. */
export function embeddedDocument(parsed: Parsed, address: string): CurrentDocument {
  const {file, field} = currentRecordLocation(address);
  let value: unknown = parsed.document.metadata;
  for (const key of field) {
    const parent = object(value, address);
    if (!Object.hasOwn(parent, key)) return fail('not_found', address, 'Record key no longer exists.');
    value = parent[key];
  }
  const raw = {...object(value, address)}, content = raw.content;
  delete raw.content;
  if (field[0] === 'replies' && raw.thread === undefined && parsed.document.metadata.thread !== undefined) raw.thread = parsed.document.metadata.thread;
  if (typeof content !== 'string') return fail('invalid_content', address, 'Embedded content must be text.');
  return {address, content, metadata: currentEmbeddedMetadata(file, field, raw) as JsonObject};
}

/** @aiPurpose Mutate only the selected YAML node in a single carrier. @aiUsage This pure operation rejects aliases, collisions and missing owners before filesystem writes. */
export function editEmbedded(parsed: Parsed, address: string, action: {create: CurrentDocument} | {patch: CurrentPatch} | {remove: true}): string {
  const {field} = currentRecordLocation(address);
  if (parsed.aliased) return fail('unsupported_yaml_edit', address, 'Edit YAML aliases directly in the source.');
  if (field[0] === 'comments' && parsed.document.metadata.schema !== 'feedback-collection') return fail('invalid_document', address, 'Expected a feedback-collection carrier.');
  if (field[0] === 'replies' && !['feedback-annotation', 'feedback-response', 'feedback-review'].includes(String(parsed.document.metadata.schema))) return fail('invalid_document', address, 'Replies require a discussion owner.');
  if (field.length === 4) embeddedDocument(parsed, `${parsed.document.address}#${field.slice(0, 2).join('/')}`);
  for (let length = 1; length < field.length; length++) {
    const prefix = field.slice(0, length), node = parsed.yaml.getIn(prefix, true);
    if (node !== undefined && !isMap(node)) return fail('invalid_document', address, 'Record containers must be keyed mappings.');
  }
  const exists = parsed.yaml.hasIn(field);
  let next = field[0] === 'comments' ? nextComment(parsed.document.metadata, parsed.document.address) : undefined;
  if ('create' in action) {
    if (exists) return fail('already_exists', address, 'Record key already exists.');
    const metadata: Record<string, JsonValue> = {...action.create.metadata} as JsonObject;
    delete metadata.schema;
    const owner = field.length === 2 ? parsed.document.address : `${parsed.document.address}#${field.slice(0, 2).join('/')}`;
    if (field.at(-2) === 'replies' && metadata.reply_to === owner) delete metadata.reply_to;
    if (field.at(-2) === 'replies' && metadata.thread === owner) delete metadata.thread;
    parsed.yaml.setIn(field, parsed.yaml.createNode({...metadata, content: action.create.content}, {aliasDuplicateObjects: false}));
    if (next !== undefined && field.length === 2 && /^c[0-9]+$/.test(field[1]!)) {
      const number = Number(field[1]!.slice(1));
      if (!Number.isSafeInteger(number) || number >= Number.MAX_SAFE_INTEGER) return fail('invalid_input', address, 'Numeric comment key exceeds the allocatable range.');
      next = Math.max(next, number + 1);
    }
  } else {
    const current = embeddedDocument(parsed, address);
    if ('remove' in action) parsed.yaml.deleteIn(field);
    else {
      const next = applyCurrentPatch(current, action.patch);
      if (!next.ok) return fail('invalid_input', address, next.error.message);
      for (const key of action.patch.metadata?.remove ?? []) parsed.yaml.deleteIn([...field, key]);
      for (const [key, value] of Object.entries(action.patch.metadata?.set ?? {})) if (key !== 'schema') parsed.yaml.setIn([...field, key], parsed.yaml.createNode(value, {aliasDuplicateObjects: false}));
      if (action.patch.content !== undefined) parsed.yaml.setIn([...field, 'content'], action.patch.content);
    }
  }
  if (next !== undefined) parsed.yaml.set('next_comment', next);
  const metadata = parsed.yaml.toString({lineWidth: 0}).replace(/\r?\n/g, parsed.newline);
  return parsed.markdown ? parsed.opening + metadata + parsed.closing + parsed.document.content : parsed.bom + metadata;
}
