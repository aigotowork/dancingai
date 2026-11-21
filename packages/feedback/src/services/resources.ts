/** @aiPurpose Coordinate ordinary attachment bytes, Resource descriptions and explicit message relations. */
import {checkCurrentRecord} from '../model/model/index.js';
import type {CurrentBytesStore, CurrentDocumentReader, CurrentDocumentWriter, CurrentFailure, CurrentRecord, CurrentResource, CurrentResult, CurrentWriteResult} from '../model/model/index.js';
import type {FeedbackReferences, FeedbackPlacement} from './ports.js';
import type {CurrentFeedbackService} from './contracts.js';
import {CURRENT_RESOURCE_MAX_BYTES} from './resource-contracts.js';
import type {CurrentFileResources, CurrentResourceDescription, CurrentResourceImportInput, CurrentResourceImportResult, CurrentResourceImportStep, CurrentResourceLinks} from './resource-contracts.js';

const hex = (bytes: Uint8Array) => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
const hash = async (bytes: Uint8Array) => 'sha256:' + hex(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', new Uint8Array(bytes))));
const failure = (code: CurrentFailure['code'], message: string, address?: string): CurrentFailure => ({code, message, ...(address ? {address} : {})});
const validLimit = (limit: number) => Number.isSafeInteger(limit) && limit > 0;

/** @aiPurpose Compose resource operations over borrowed record and byte ports. @aiUsage Serialize complete import/link operations externally; each byte and record effect remains separately observable. No URI is fetched. */
export function composeFeedbackResources(dependencies: {reader: CurrentDocumentReader; writer: CurrentDocumentWriter; bytes: CurrentBytesStore; service: CurrentFeedbackService; references: FeedbackReferences; placement: FeedbackPlacement;
  /** Read the declared location without confusing a source file with a stored blob key. */
  readLocation?: (location: Exclude<CurrentResourceDescription['location'], {kind: 'uri'}>, maxBytes: number) => Promise<CurrentResult<Uint8Array>>;
}): CurrentFileResources {
  const {reader, writer, bytes, service, references, placement} = dependencies;
  async function describeResource(address: string): Promise<CurrentResult<CurrentResourceDescription>> {
    const read = await reader.read(address);
    if (!read.ok) return read;
    const checked = checkCurrentRecord(read.value);
    if (!checked.valid || checked.record.metadata.schema !== 'feedback-resource') return {ok: false, error: {...failure('invalid_document', 'Expected a valid Resource descriptor.', address), ...(!checked.valid ? {diagnostics: checked.diagnostics} : {})}};
    const record = checked.record as CurrentRecord<CurrentResource>, location = record.metadata.location;
    try {
      return {ok: true, value: {address, record, location: typeof location.file === 'string' ? {kind: 'file', file: references.reference(address, location.file)} : typeof location.blob === 'string' ? {kind: 'blob', key: references.reference(address, location.blob)} : {kind: 'uri', uri: location.uri!}}};
    } catch (error) {return {ok: false, error: failure('out_of_scope', String(error), address)};}
  }
  async function ownerRecord(address: string): Promise<CurrentResult<{record: CurrentRecord; field: 'resources' | 'outputs'; refs: string[]}>> {
    const read = await reader.read(address);
    if (!read.ok) return read;
    const checked = checkCurrentRecord(read.value);
    if (!checked.valid) return {ok: false, error: {...failure('invalid_document', 'Expected a valid message.', address), diagnostics: checked.diagnostics}};
    const schema = checked.record.metadata.schema;
    if (schema !== 'feedback-annotation' && schema !== 'feedback-response') return {ok: false, error: failure('invalid_input', 'Resource association requires Annotation or Response.', address)};
    const field = schema === 'feedback-annotation' ? 'resources' : 'outputs';
    return {ok: true, value: {record: checked.record, field, refs: checked.record.metadata[field] as string[] | undefined ?? []}};
  }
  async function resources(owner: string): Promise<CurrentResult<CurrentResourceLinks>> {
    const record = await ownerRecord(owner); if (!record.ok) return record;
    const value: CurrentResourceLinks = {owner, field: record.value.field, items: [], complete: true};
    for (const ref of record.value.refs) {
      let address: string;
      try {address = references.reference(owner, ref);} catch (error) {
        value.items.push({ref, error: failure('out_of_scope', String(error), owner)}); value.complete = false; continue;
      }
      const result = await describeResource(address);
      value.items.push({ref, address, ...(result.ok ? {resource: result.value} : {error: result.error})});
      if (!result.ok) value.complete = false;
    }
    return {ok: true, value};
  }
  async function readResource(address: string, options: {owner?: string; maxBytes?: number} = {}): ReturnType<CurrentFileResources['readResource']> {
    const limit = options.maxBytes ?? CURRENT_RESOURCE_MAX_BYTES;
    if (!validLimit(limit)) return {ok: false, error: failure('invalid_input', 'maxBytes must be a positive safe integer.', address)};
    if (options.owner !== undefined) {
      const links = await resources(options.owner); if (!links.ok) return links;
      if (!links.value.items.some(item => item.address === address && item.resource)) return {ok: false, error: failure('out_of_scope', 'Resource is not currently linked from this message.', address)};
    }
    const described = await describeResource(address); if (!described.ok) return described;
    const resource = described.value;
    if (resource.location.kind === 'uri') return {ok: true, value: {state: 'external', resource, uri: resource.location.uri}};
    const key = resource.location.kind === 'blob' ? resource.location.key : resource.location.file;
    const content = await (dependencies.readLocation ? dependencies.readLocation(resource.location, limit) : bytes.readBytes(key, limit)); if (!content.ok) return content;
    const digest = await hash(content.value), declared = resource.record.metadata;
    if (declared.byteLength !== undefined && declared.byteLength !== content.value.byteLength || declared.digest !== undefined && declared.digest !== digest) return {ok: false, error: {...failure('invalid_document', 'Resource bytes differ from the declared length or digest.', address), diagnostics: [{code: 'resource_changed', message: 'Saved resource integrity check failed.', address: key}]}};
    return {ok: true, value: {state: 'bytes', resource, ...(resource.location.kind === 'blob' ? {key} : {file: key}), bytes: content.value, byteLength: content.value.byteLength, digest, verification: {byteLength: declared.byteLength !== undefined, digest: declared.digest !== undefined}}};
  }
  async function importResource(input: CurrentResourceImportInput): Promise<CurrentResourceImportResult> {
    const steps: CurrentResourceImportStep[] = [];
    let attempted: CurrentResourceImportStep | undefined;
    try {
      const limit = input.maxBytes ?? CURRENT_RESOURCE_MAX_BYTES;
      if (!validLimit(limit) || !(input.bytes instanceof Uint8Array) || input.bytes.byteLength > limit) return {ok: false, error: failure('invalid_input', 'Expected bounded Uint8Array bytes and a positive maxBytes.'), effect: 'none', steps};
      const copy = new Uint8Array(input.bytes), token = hex(globalThis.crypto.getRandomValues(new Uint8Array(6)));
      const {address, file, kind = 'file'} = placement.resource(input, token);
      const record: CurrentRecord<CurrentResource> = {address, content: '', metadata: {schema: 'feedback-resource', name: input.name, mediaType: input.mediaType, byteLength: copy.byteLength, digest: await hash(copy), location: kind === 'blob' ? {blob: references.authored(address, file)} : {file: references.authored(address, file)}, created_at: new Date().toISOString(), ...(input.source !== undefined ? {source: input.source} : {}), ...(input.description !== undefined ? {description: input.description} : {})}};
      const checked = checkCurrentRecord(record);
      if (!checked.valid) return {ok: false, error: {...failure('invalid_input', 'Invalid resource import metadata.', address), diagnostics: checked.diagnostics}, effect: 'none', steps};
      const byteStep: CurrentResourceImportStep = {kind: 'bytes', address: file, effect: 'not_attempted'};
      const recordStep: CurrentResourceImportStep = {kind: 'resource', address, effect: 'not_attempted'};
      steps.push(byteStep, recordStep);
      attempted = byteStep;
      const stored = await bytes.createBytes(file, copy, limit);
      byteStep.effect = stored.ok ? 'saved' : stored.effect;
      if (!stored.ok) {byteStep.error = stored.error; return {ok: false, error: stored.error, effect: stored.effect, steps};}
      attempted = recordStep;
      const published = await writer.create(record);
      recordStep.effect = published.ok ? 'saved' : published.effect;
      if (!published.ok) {recordStep.error = published.error; return {ok: false, error: published.error, effect: published.effect === 'unknown' ? 'unknown' : 'partial', steps};}
      return {ok: true, value: {address, record, location: kind === 'blob' ? {kind: 'blob', key: file} : {kind: 'file', file}}, steps};
    } catch (error) {
      const issue = failure(attempted ? 'io_error' : 'invalid_input', String(error), attempted?.address);
      if (attempted) {attempted.effect = 'unknown'; attempted.error = issue;}
      return {ok: false, error: issue, effect: attempted ? 'unknown' : 'none', steps};
    }
  }
  async function association(owner: string, resource: string, attach: boolean): Promise<CurrentWriteResult<{address: string}>> {
    const current = await ownerRecord(owner); if (!current.ok) return {...current, effect: 'none'};
    let next: string[];
    try {
      const ref = references.authored(owner, resource);
      if (attach) {
        const described = await describeResource(resource); if (!described.ok) return {...described, effect: 'none'};
        if (current.value.refs.some(value => references.reference(owner, value) === resource)) return {ok: true, value: {address: owner}};
        next = [...current.value.refs, ref];
      } else next = current.value.refs.filter(value => references.reference(owner, value) !== resource);
    } catch (error) {return {ok: false, effect: 'none', error: failure('invalid_input', String(error), owner)};}
    return service.edit(owner, {metadata: {set: {[current.value.field]: next}}});
  }
  return {importResource, describeResource, readResource, resources, attachResource: (owner, resource) => association(owner, resource, true), detachResource: (owner, resource) => association(owner, resource, false)};
}

/** @aiPurpose Validate newly attached Resource descriptions before automatic message creation. @aiUsage Pure record syntax allows later missing refs; automatic creation admits only existing valid descriptors. No bytes or URIs are implicitly fetched. */
export async function checkResourceReferences(reader: CurrentDocumentReader, owner: string, refs: readonly string[] | undefined, references: FeedbackReferences): Promise<CurrentResult<void>> {
  for (const ref of refs ?? []) {
    let address: string;
    try {address = references.reference(owner, ref);} catch (error) {return {ok: false, error: failure('invalid_input', String(error), owner)};}
    const read = await reader.read(address); if (!read.ok) return read;
    const checked = checkCurrentRecord(read.value);
    if (!checked.valid || checked.record.metadata.schema !== 'feedback-resource') return {ok: false, error: failure('invalid_document', 'Attachment must reference an existing valid Resource.', address)};
  }
  return {ok: true, value: undefined};
}
