import type {z} from 'zod';
/** Frozen observations persisted independently of Feedback messages and live Runtime sessions. */
import type {ContextSnapshot, ContextJson} from './snapshot.js';
export type {ContextSnapshot, ContextJson};
export type ContextLane = z.infer<typeof import('./contract/schema.js').contextLaneSchema>;
export type ContextStructure = z.infer<typeof import('./contract/schema.js').contextStructureSchema>;
export type ContextVisualRole = 'selected' | 'parent' | 'page';
export type ContextVisual = z.infer<typeof import('./contract/schema.js').contextVisualSchema>;
export type ContextCapture = z.infer<typeof import('./contract/schema.js').contextCaptureSchema>;
export type ContextReferencedCapture = z.infer<typeof import('./contract/schema.js').contextReferencedCaptureSchema>;
export type ContextVisualReference = z.infer<typeof import('./contract/schema.js').contextVisualReferenceSchema>;
/** A retained Context carries the exact original binary identity admitted when the manifest was saved. */
export type ContextUploadedImage = ContextVisualReference & {byteLength: number; digest: string};
export interface ContextUploadAccess {
  resolve(image: ContextVisualReference, maxBytes: number): Promise<Pick<ContextUploadedImage, 'byteLength' | 'digest'> | undefined>;
  read(image: ContextUploadedImage, maxBytes: number): Promise<Uint8Array | undefined>;
}
export type ContextSummary = z.infer<typeof import('./contract/schema.js').contextSummarySchema>;
export type ContextLaneValue = Extract<ContextReadResult, {state: 'available'}>['value'];
export const CONTEXT_MAX_BYTES = 8 * 1024 * 1024;
export const CONTEXT_MAX_NODES = 2000;
export const CONTEXT_MAX_IMAGES = 4;
/** Page-root levels retained in a frozen capture; live exploration sets its own depth. */
export const CONTEXT_CAPTURE_DEPTH = 3;
/** Hosts bind these providers to one actual Document or Runtime scope. */
export interface InspectionProvider {
  readonly kind: 'runtime' | 'html';
  readonly scopeId: string;
  isCurrent(): boolean;
  /** depth defaults to 1 and must be a positive integer when supplied. Use 2000
   * (the node budget) for bounded full-depth exploration; never pass Infinity. */
  readStructure(input: {rootId?: string; depth?: number; technical?: boolean; selectedId?: string}): Promise<InspectionStructure>;
  capture(nodeId: string, signal?: AbortSignal): Promise<ContextCapture>;
}
export type InspectionStructure = z.infer<typeof import('./contract/schema.js').inspectionStructureSchema>;
export type ContextImportStep = z.infer<typeof import('./contract/schema.js').contextImportStepSchema>;
/** Minimal borrowed byte owner. No Annotation, Issue, index or provider lifetime is owned here. */
export interface ContextResources {
  importResource(input: {directory: string; name: string; mediaType: string; bytes: Uint8Array; maxBytes?: number}): Promise<
    {ok: true; value: {address: string}; steps: ContextImportStep[]} |
    {ok: false; error: {code: string; message: string}; effect: 'none' | 'partial' | 'unknown'; steps: ContextImportStep[]}>;
  readResource(address: string, options?: {maxBytes?: number}): Promise<
    {ok: true; value: {state: 'bytes'; bytes: Uint8Array} | {state: 'external'; uri: string}} |
    {ok: false; error: {code: string; message: string}}>;
}
export type ContextReference = z.infer<typeof import('./contract/schema.js').contextReferenceSchema>;
export type ContextImportResult = z.infer<typeof import('./contract/schema.js').contextImportResultSchema>;

export type ContextReadResult = z.infer<typeof import('./contract/schema.js').contextReadResultSchema>;

export interface ContextService {
  importCapture(input: {capture: ContextCapture}): Promise<ContextImportResult>;
  importReferencedCapture(input: {capture: ContextReferencedCapture}): Promise<ContextImportResult>;
  read(resourceAddress: string, lane?: ContextLane): Promise<ContextReadResult>;
  stopAdmission(): void;
  whenDrained(): Promise<void>;
}
