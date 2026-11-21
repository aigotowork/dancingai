import {contextReadResultSchema, contextReferencedCaptureSchema, contextVisualReferenceSchema} from './contract/schema.js';
/** Retain immutable context manifests and original images through a borrowed Resource owner. */
import type {ContextCapture, ContextImportResult, ContextImportStep, ContextLaneValue, ContextReadResult, ContextResources, ContextService, ContextUploadAccess, ContextUploadedImage, ContextVisual} from './contracts.js';
import {CONTEXT_MAX_BYTES, CONTEXT_MAX_IMAGES} from './contracts.js';
import {contextLanes, object, summarizeContext, validResourceAddress, validateContextCapture} from './validation.js';
type LocalImage = Pick<ContextVisual, 'role' | 'basis' | 'capturedAt' | 'mediaType'> & {resourceAddress: string};
type Manifest = {schemaVersion: 'inspection-context/1'; capture: Omit<ContextCapture, 'visual'>; visual: (LocalImage | ContextUploadedImage)[]};
const bytes = (base64: string) => Uint8Array.from(atob(base64), char => char.charCodeAt(0));
const base64 = (value: Uint8Array) => {let text = ''; for (let offset = 0; offset < value.length; offset += 8192) text += String.fromCharCode(...value.subarray(offset, offset + 8192)); return btoa(text);};
function manifest(value: unknown): Manifest {
  if (!object(value) || value.schemaVersion !== 'inspection-context/1' || !object(value.capture) || 'visual' in value.capture || !Array.isArray(value.visual) || value.visual.length > CONTEXT_MAX_IMAGES) throw new TypeError('Not a context manifest');
  validateContextCapture(value.capture);
  for (const item of value.visual) {
    if (!object(item)) throw new TypeError('Invalid context visual address');
    if ('resourceId' in item) {
      const {byteLength, digest, ...reference} = item;
      contextVisualReferenceSchema.parse(reference);
      if (!validUploadedIdentity(byteLength, digest)) throw new TypeError('Invalid uploaded Context image identity');
    } else {
      if (!validResourceAddress(item.resourceAddress)) throw new TypeError('Invalid context visual address');
      validateContextCapture({snapshot: value.capture.snapshot, visual: [{...item, base64: 'AA=='}]});
    }
  }
  return value as unknown as Manifest;
}
const validUploadedIdentity = (length: unknown, digest: unknown): boolean =>
  typeof length === 'number' && Number.isSafeInteger(length) && length > 0 && length <= CONTEXT_MAX_BYTES &&
  typeof digest === 'string' && /^sha256:[a-f0-9]{64}$/.test(digest);
/** directory is an explicit host-owned Resource placement value; this service never opens or closes storage. */
export function createContextService(options: {resources: ContextResources; directory: string; uploads?: ContextUploadAccess | undefined}): ContextService {
  if (!validResourceAddress(options.directory)) throw new TypeError('Select a safe relative Resource directory');
  const {resources, directory} = options;
  let stopped = false;
  const running = new Set<Promise<unknown>>();
  function admit<T>(run: () => Promise<T>): Promise<T> {
    if (stopped) return Promise.reject(new Error('Context service is draining'));
    const result = Promise.resolve().then(run); running.add(result);
    void result.then(() => running.delete(result), () => running.delete(result)); return result;
  }
  async function load(address: string): Promise<Uint8Array> {
    if (!validResourceAddress(address) || !address.startsWith(directory + '/')) throw new TypeError('Resource is outside the context directory');
    const result = await resources.readResource(address, {maxBytes: CONTEXT_MAX_BYTES});
    if (!result.ok) {const error = new Error(result.error.message); error.name = result.error.code; throw error;}
    if (result.value.state !== 'bytes' || result.value.bytes.byteLength > CONTEXT_MAX_BYTES) throw new Error('Original Resource bytes unavailable');
    return result.value.bytes;
  }
  async function save(capture: Manifest['capture'], visual: Manifest['visual'], steps: ContextImportStep[]): Promise<ContextImportResult> {
    const record: Manifest = {schemaVersion: 'inspection-context/1', capture, visual};
    const payload = new TextEncoder().encode(JSON.stringify(record));
    if (payload.byteLength > CONTEXT_MAX_BYTES) return {
      state: 'failed', effect: steps.some(step => step.effect === 'saved') ? 'partial' : 'none',
      message: 'Context manifest exceeds its byte budget', steps,
    };
    const result = await resources.importResource({directory, name: 'context.json', mediaType: 'application/json', bytes: payload, maxBytes: CONTEXT_MAX_BYTES});
    steps.push(...result.steps);
    if (!result.ok) return {state: 'failed', effect: result.effect === 'unknown' ? 'unknown' : steps.some(step => step.effect === 'saved') ? 'partial' : result.effect, message: result.error.message, steps};
    if (!validResourceAddress(result.value.address) || !result.value.address.startsWith(directory + '/')) throw new Error('Resource owner returned an invalid address');
    return {state: 'saved', reference: {resourceAddress: result.value.address, summary: summarizeContext({...capture, visual})}, steps};
  }
  return {
    importCapture(input) {
      // Clone before the first await: later caller edits can never replace the original capture.
      validateContextCapture(input.capture);
      const capture = structuredClone(input.capture);
      return admit(async (): Promise<ContextImportResult> => {
        const steps: ContextImportStep[] = [], visual: Manifest['visual'] = [];
        let attempted = false;
        try {
          for (const image of capture.visual ?? []) {
            attempted = true;
            const result = await resources.importResource({directory, name: 'context-image', mediaType: image.mediaType, bytes: bytes(image.base64), maxBytes: CONTEXT_MAX_BYTES});
            steps.push(...result.steps);
            if (!result.ok) return {state: 'failed', effect: result.effect === 'unknown' ? 'unknown' : steps.some(step => step.effect === 'saved') ? 'partial' : result.effect, message: result.error.message, steps};
            if (!validResourceAddress(result.value.address) || !result.value.address.startsWith(directory + '/')) throw new Error('Resource owner returned an invalid address');
            visual.push({...(image.role ? {role: image.role} : {}), basis: image.basis, capturedAt: image.capturedAt, mediaType: image.mediaType, resourceAddress: result.value.address});
          }
          const {visual: _visual, ...snapshot} = capture;
          attempted = true;
          return await save(snapshot, visual, steps);
        } catch (error) {return {state: 'failed', effect: attempted ? 'unknown' : 'none', message: String(error), steps};}
      });
    },
    importReferencedCapture(input) {
      const {visual: references, ...capture} = structuredClone(contextReferencedCaptureSchema.parse(input.capture));
      return admit(async (): Promise<ContextImportResult> => {
        const visual: ContextUploadedImage[] = [], steps: ContextImportStep[] = [];
        const unavailable = {state: 'failed', effect: 'none', message: 'Original Context image unavailable or outside the byte budget', steps} as const;
        let remaining = CONTEXT_MAX_BYTES, attempted = false;
        try {
          for (const image of references ?? []) {
            if (!remaining || !options.uploads) return unavailable;
            const original = await options.uploads.resolve(image, remaining);
            if (!original || !validUploadedIdentity(original.byteLength, original.digest) || original.byteLength > remaining) return unavailable;
            remaining -= original.byteLength;
            visual.push({...image, ...original});
          }
          attempted = true;
          return await save(capture, visual, steps);
        } catch (error) {return {state: 'failed', effect: attempted ? 'unknown' : 'none', message: attempted ? String(error) : unavailable.message, steps};}
      });
    },
    read(resourceAddress, lane = 'summary') {
      if (!validResourceAddress(resourceAddress) || !contextLanes.includes(lane)) return Promise.reject(new TypeError('Invalid context address or lane'));
      return admit(async (): Promise<ContextReadResult> => {
        try {
          const record = manifest(JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(await load(resourceAddress))));
          const snapshot = record.capture.snapshot;
          let value: ContextLaneValue | undefined;
          switch (lane) {
            case 'summary': {const summary = summarizeContext(record.capture); value = {...summary, lanes: [...summary.lanes, ...(record.visual.length ? ['visual' as const] : [])]}; break;}
            case 'snapshot': value = snapshot; break;
            case 'structure': value = record.capture.structure; break;
            case 'source': value = snapshot.kind === 'component' ? snapshot.component.source : undefined; break;
            case 'state': value = snapshot.kind === 'component' ? snapshot.state : undefined; break;
            case 'visual': {
              if (!record.visual.length) break;
              const images: ContextVisual[] = []; let total = 0;
              for (const item of record.visual) {
                const remaining = CONTEXT_MAX_BYTES - total;
                const content = 'resourceId' in item
                  ? item.byteLength <= remaining && await options.uploads?.read(item, remaining)
                  : await load(item.resourceAddress);
                if (!content || ('resourceId' in item && content.byteLength !== item.byteLength)) throw new Error('Original Context image unavailable or changed');
                total += content.byteLength;
                if (total > CONTEXT_MAX_BYTES) throw new Error('Visual lane exceeds byte budget');
                images.push({...(item.role ? {role: item.role} : {}), basis: item.basis, capturedAt: item.capturedAt, mediaType: item.mediaType, base64: base64(content)});
              }
              value = images; break;
            }
          }
          return value === undefined ? {state: 'unavailable', resourceAddress, lane, message: 'This lane was not captured'} : contextReadResultSchema.parse({state: 'available', resourceAddress, lane, value});
        } catch (error) {return {state: error instanceof Error && ['not_found', 'not-found'].includes(error.name) ? 'not-found' : 'unavailable', resourceAddress, lane, message: error instanceof Error ? error.message : String(error)};}
      });
    },
    stopAdmission() {stopped = true;},
    async whenDrained() {while (running.size) await Promise.allSettled([...running]);},
  };
}
