/** @aiPurpose Read original Notes materials and explicitly imported frozen values with bounded byte transfer. */
import {summarizeContext, type ContextCapture, type ContextJson} from '@dancingai/inspection-contracts/context';
import type {NotesClient} from '../feedback-ui/context-composer/native-contract.js';
import type {PromptResourceInput} from '../feedback-ui/context-composer/contracts.js';
import {validatePromptResource} from '../feedback-ui/context-composer/model.js';
type Material = {id: string; name: string; capture: ContextCapture} | {id: string; resource: PromptResourceInput};
const json = (value: unknown): ContextJson => JSON.parse(JSON.stringify(value));
export function encodeBytes(bytes: Uint8Array): string {let binary = ''; for (const byte of bytes) binary += String.fromCharCode(byte); return btoa(binary);}
function bytes(resource: PromptResourceInput) {return Uint8Array.from(atob(resource.base64), char => char.charCodeAt(0));}
function info(value: Material) {
  return 'capture' in value
    ? {id: value.id, kind: 'capture' as const, name: value.name, mediaType: 'application/json', sizeBytes: new TextEncoder().encode(JSON.stringify(value.capture)).length, capturedAt: value.capture.snapshot.capturedAt}
    : {id: value.id, kind: 'attachment' as const, name: value.resource.name, mediaType: value.resource.mediaType, sizeBytes: bytes(value.resource).length, ...(value.resource.capturedAt ? {capturedAt: value.resource.capturedAt} : {})};
}

export function createPageResources(notes: NotesClient, newId: () => string) {
  const imported = new Map<string, Material>();
  let importedBytes = 0;
  async function materials(): Promise<Material[]> {
    const note = await notes.read({});
    const prefix = `notes:${note.version.draftId}`;
    const comments = [...(note.content.comments ?? []), {...note.content, id: note.content.commentId ?? 'initial'}];
    return [...imported.values(), ...comments.flatMap(comment => {
      const owner = comment.id === 'initial' ? prefix : `${prefix}:comment:${encodeURIComponent(comment.id)}`;
      return [...comment.references.map(reference => ({id: `${owner}:capture:${reference.id}`, name: `context-${reference.id}`, capture: {snapshot: reference.context, ...(reference.structure ? {structure: reference.structure} : {}), ...(reference.visual ? {visual: reference.visual} : {})}})),
        ...[...(comment.images ?? []), ...(comment.resources ?? [])].map(resource => ({id: `${owner}:attachment:${resource.id}`, resource}))];
    })];
  }
  async function get(id: string) {
    const value = imported.get(id) ?? (await materials()).find(item => item.id === id);
    if (!value) throw Object.assign(new Error('Resource is no longer in this original Notes scope'), {code: 'NOT_FOUND'});
    return value;
  }
  return {
    list: async ({offset = 0, limit = 50}: {offset?: number; limit?: number}) => {const values = await materials(); return {items: values.slice(offset, offset + limit).map(info), nextOffset: offset + limit < values.length ? offset + limit : null};},
    stat: async ({id}: {id: string}) => info(await get(id)),
    async read({id, lane = 'summary', offset = 0, maxBytes = 65536}: {id: string; lane?: string; offset?: number; maxBytes?: number}) {
      const item = await get(id);
      if ('capture' in item) {
        const {capture} = item;
        const value = lane === 'summary' ? summarizeContext(capture) : lane === 'snapshot' ? capture.snapshot : lane === 'structure' ? capture.structure : lane === 'visual' ? capture.visual : capture.snapshot.kind === 'component' ? lane === 'state' ? capture.snapshot.state : lane === 'source' ? capture.snapshot.component.source : undefined : undefined;
        if (value === undefined) throw Object.assign(new Error('Requested lane is absent in this frozen capture'), {code: 'NOT_FOUND'});
        if (new TextEncoder().encode(JSON.stringify(value)).length > maxBytes) throw Object.assign(new Error('Structured lane exceeds maxBytes; read narrower lanes or raise the bounded limit'), {code: 'LIMIT'});
        return {id, value: json(value), nextOffset: null, truncated: false};
      }
      if (!/^(?:text\/|application\/(?:json|javascript|xml)|image\/svg\+xml)/i.test(item.resource.mediaType)) throw Error('This resource is binary; use readBytes');
      const data = bytes(item.resource);
      if (offset < data.length && (data[offset]! & 0xc0) === 0x80) throw Error('Text offset must start at a UTF-8 character boundary');
      let end = Math.min(data.length, offset + maxBytes);
      while (end < data.length && end > offset && (data[end]! & 0xc0) === 0x80) end--;
      if (end === offset && offset < data.length) throw Object.assign(new Error('maxBytes cannot hold the next UTF-8 character; increase it or use readBytes'), {code: 'LIMIT'});
      return {id, value: new TextDecoder('utf-8', {fatal: true}).decode(data.slice(offset, end)), nextOffset: end < data.length ? end : null, truncated: end < data.length};
    },
    async readBytes({id, offset = 0, maxBytes = 65536}: {id: string; offset?: number; maxBytes?: number}) {
      const item = await get(id);
      const data = 'capture' in item ? new TextEncoder().encode(JSON.stringify(item.capture)) : bytes(item.resource);
      const end = Math.min(data.length, offset + maxBytes);
      return {id, mediaType: 'capture' in item ? 'application/json' : item.resource.mediaType, base64: encodeBytes(data.slice(offset, end)), totalBytes: data.length, nextOffset: end < data.length ? end : null};
    },
    async import(input: {capture: ContextCapture} | {resource: PromptResourceInput}) {
      if ('resource' in input) validatePromptResource(input.resource);
      const id = `local:${newId()}`, value: Material = 'capture' in input ? {id, name: 'Imported context', capture: structuredClone(input.capture)} : {id, resource: structuredClone(input.resource)};
      const metadata = info(value);
      if (imported.size >= 128 || importedBytes + metadata.sizeBytes > 32 * 1024 * 1024) throw Object.assign(new Error('Local resource budget reached'), {code: 'LIMIT'});
      imported.set(id, value); importedBytes += metadata.sizeBytes; return metadata;
    },
    dispose() {imported.clear(); importedBytes = 0;},
  };
}
