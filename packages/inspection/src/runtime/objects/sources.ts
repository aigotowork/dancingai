/** @aiPurpose Source associations preserve native identity and do not mutate application objects. */
import {ObjectInspectionError, type ObjectSourceLocation} from './contracts.js';
const slot = Symbol.for('@dancingai/objects/source-associations/v1');
function associations(): WeakMap<object, readonly ObjectSourceLocation[]> {
  let map = Reflect.get(globalThis, slot) as WeakMap<object, readonly ObjectSourceLocation[]> | undefined;
  if (!map) {map = new WeakMap(); Object.defineProperty(globalThis, slot, {value: map});}
  return map;
}
/** Record at a creation or rendering boundary, never infer an original location from reflection. */
export function defineObjectSource<T extends object>(object: T, source?: ObjectSourceLocation | Pick<ObjectSourceLocation, 'kind' | 'name'>): T {
  if (!object || !['object', 'function'].includes(typeof object)) throw new ObjectInspectionError('INVALID', 'Expected a native object');
  // Markers are inert in ordinary production builds where the development plugin is disabled.
  if (!source || !('file' in source)) return object;
  const position = source;
  if (typeof position.file !== 'string' || !position.file.trim() || position.file.length > 4096) throw new ObjectInspectionError('INVALID', 'Expected a bounded source file');
  if (!Number.isSafeInteger(position.line) || position.line < 1 || position.column !== undefined && (!Number.isSafeInteger(position.column) || position.column < 0)) throw new ObjectInspectionError('INVALID', 'Expected one-based line and zero-based column');
  if (source.kind !== undefined && !['create', 'definition', 'render'].includes(source.kind) || source.name !== undefined && (typeof source.name !== 'string' || source.name.length > 500)) throw new ObjectInspectionError('INVALID', 'Invalid source role or name');
  const map = associations(), previous = map.get(object) ?? [];
  // Repeated render registrations replace the same semantic role without growing every frame.
  if (previous.some(item => item.kind === source.kind && item.file === position.file && item.line === position.line && item.column === position.column && item.name === source.name)) return object;
  const next = previous.filter(item => item.kind !== source.kind);
  const location = Object.freeze({file: position.file, line: position.line, ...(position.column === undefined ? {} : {column: position.column}), ...(source.kind === undefined ? {} : {kind: source.kind}), ...(source.name === undefined ? {} : {name: source.name})});
  map.set(object, Object.freeze([...next, location])); return object;
}
export function readObjectSources(object: object): readonly ObjectSourceLocation[] {
  return associations().get(object) ?? [];
}
