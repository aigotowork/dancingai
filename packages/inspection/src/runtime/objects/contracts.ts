/** Framework-neutral, in-process contracts. Native references never cross JSON transport. */
import type {SourceLocation} from '@dancingai/inspection-contracts/values';
export type ObjectData = null | boolean | number | string | readonly ObjectData[] | {readonly [key: string]: ObjectData};
/** Original source position: one-based line, zero-based column, supplied by application or build adapter. */
export interface ObjectSourceLocation extends Readonly<SourceLocation> {
  readonly kind?: 'create' | 'definition' | 'render';
  readonly name?: string;
}
export interface ObjectHandle {readonly scope: string; readonly source: string; readonly generation: number; readonly id: string}
export interface ObjectSummary {
  readonly id: string;
  readonly label: string;
  readonly type: string;
  /** Optional application-owned source association. */
  readonly sources?: readonly ObjectSourceLocation[];
}
export interface ObjectRelation {readonly type: string; readonly target: {readonly source: string; readonly id: string}}
export interface ObjectBounds {readonly x: number; readonly y: number; readonly width: number; readonly height: number}
export interface ObjectImage {
  readonly dataUrl: string;
  readonly scope: 'object' | 'scene' | 'viewport';
  readonly capturedAt: string;
  readonly gaps: readonly string[];
}
export interface ObjectLease {dispose(): void}
export interface InspectionCapabilities {
  bounds?(): ObjectBounds | undefined;
  highlight?(): ObjectLease;
  capture?(): ObjectImage | Promise<ObjectImage>;
  captureScene?(): ObjectImage | Promise<ObjectImage>;
  exportObject?(): ObjectImage | Promise<ObjectImage>;
}
export interface InspectedObject extends ObjectSummary {
  readonly data: ObjectData;
  readonly relations: readonly ObjectRelation[];
  readonly gaps: readonly string[];
  readonly revision?: string;
  readonly capabilities?: InspectionCapabilities;
}
/** IDs identify the same object throughout a registration. Retired IDs must not be reused. */
export interface ObjectInspectionProvider {
  readonly protocolVersion?: typeof OBJECT_INSPECTION_PROTOCOL_VERSION;
  readonly id: string;
  readonly label: string;
  isCurrent(): boolean;
  list(limit: number): {readonly items: readonly ObjectSummary[]; readonly truncated: boolean};
  inspect(id: string): InspectedObject | undefined;
  getObject?(id: string): object | undefined;
  hitTest?(point: {x: number; y: number}): string | undefined;
}
export const OBJECT_INSPECTION_PROTOCOL_VERSION = 1 as const;
export interface ObjectInspectionEvent {
  readonly type: 'registered' | 'unregistered' | 'disposed';
  readonly source?: string;
  readonly generation?: number;
}
export interface NativeMethodDescription {
  readonly name: string;
  readonly description?: string;
  readonly effect?: 'read' | 'write' | 'unknown';
  readonly parameters?: ObjectData;
  readonly returns?: ObjectData;
}
export interface NativeObjectDescription {
  readonly label?: string;
  readonly type?: string;
  readonly description?: string;
  readonly methods?: readonly NativeMethodDescription[];
}
/** Optional trusted, descriptive application hook. It never supplies execution wrappers. */
export const describeInspectionObject = Symbol.for('@dancingai/objects/describe/v1');
export interface SelfDescribingObject {[describeInspectionObject](): NativeObjectDescription}
export class ObjectInspectionError extends Error {
  constructor(readonly code: 'STALE' | 'NOT_FOUND' | 'UNAVAILABLE' | 'CONFLICT' | 'INVALID' | 'LIMIT', message: string) {
    super(message); this.name = 'ObjectInspectionError';
  }
}
