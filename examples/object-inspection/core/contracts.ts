/** @aiPurpose Define the isolated in-process object/provider contract; no framework or UI dependency. */
import type {ReturnedObject} from './returns.js';
export type Json = null | boolean | number | string | readonly Json[] | {readonly [key: string]: Json};
export interface ObjectRef {readonly scope: string; readonly source: string; readonly generation: number; readonly id: string;}
export interface Address {readonly source: string; readonly id: string;}
export interface Relation {readonly type: string; readonly target: Address;}
export interface Summary {readonly id: string; readonly label: string; readonly type: string;}
export interface Lease {dispose(): void;}
export interface Bounds {readonly x: number; readonly y: number; readonly width: number; readonly height: number; readonly coordinateSpace: 'viewport-css';}
export interface ImageObservation {
  readonly purpose?: 'screenshot' | 'object-export'; readonly dataUrl: string; readonly scope: 'object' | 'scene' | 'viewport'; readonly capturedAt: string; readonly gaps: readonly string[];
}
export interface Operation {
  readonly description?:string; readonly outputSchema?:Json; readonly id: string; readonly label: string; readonly effect: 'read' | 'write'; readonly inputSchema: Json;
  /** Adapter validates actual input and atomically checks the revision at the write point. */
  execute(input: Json, expectedRevision: string): Json | ReturnedObject | Promise<Json | ReturnedObject>;
}
export interface ObjectCapabilities {
  bounds?(): Bounds | undefined;
  highlight?(): Lease;
  capture?(): ImageObservation | Promise<ImageObservation>;
  captureScene?(): ImageObservation | Promise<ImageObservation>;
  exportObject?(): ImageObservation | Promise<ImageObservation>;
  readonly operations?: readonly Operation[];
}
export interface Subject extends Summary {
  readonly description?:string;
  readonly revision: string; readonly data: Json; readonly relations: readonly Relation[]; readonly gaps: readonly string[];
  readonly capabilities?: ObjectCapabilities;
}
export interface Provider {
  readonly id: string; readonly label: string;
  isCurrent(): boolean;
  list(limit: number): {readonly items: readonly Summary[]; readonly truncated: boolean};
  read(id: string): Subject | undefined;
  getObject?(id:string):object|undefined;
  hitTest?(point: {x: number; y: number}): string | undefined;
}
export interface Observation {
  readonly description?:string;
  readonly ref: ObjectRef; readonly label: string; readonly type: string; readonly revision: string; readonly capturedAt: string; readonly data: Json;
  readonly relations: readonly {type: string; address: Address; target: ObjectRef | null}[];
  readonly capabilities: readonly ('bounds' | 'highlight' | 'capture' | 'captureScene' | 'exportObject' | 'operations')[];
  readonly operations: readonly {id: string; label: string; description?:string; outputSchema?:Json; effect: 'read' | 'write'; inputSchema: Json}[];
  readonly gaps: readonly string[];
}
export type InspectionErrorCode = 'STALE' | 'NOT_FOUND' | 'UNAVAILABLE' | 'CONFLICT' | 'INVALID' | 'LIMIT' | 'OUTCOME_UNKNOWN';
export class InspectionError extends Error {
  constructor(readonly code: InspectionErrorCode, message: string) {super(message); this.name = 'InspectionError';}
}
