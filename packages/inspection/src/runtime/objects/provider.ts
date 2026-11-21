import {OBJECT_INSPECTION_PROTOCOL_VERSION, ObjectInspectionError, type ObjectInspectionProvider} from './contracts.js';

/** Read the declaration without evaluating accessors. Prototype methods support class-based adapters. */
function member(object: object, name: string): unknown {
  let cursor: object | null = object;
  for (let depth = 0; cursor && depth < 8; depth++, cursor = Object.getPrototypeOf(cursor)) {
    const descriptor = Object.getOwnPropertyDescriptor(cursor, name);
    if (descriptor) {
      if (!('value' in descriptor)) throw new ObjectInspectionError('INVALID', `Provider ${name} must be a data property or method`);
      return descriptor.value;
    }
  }
}
/** Pin the registration contract while calling methods against the original implementation and its state. */
export function defineObjectInspectionProvider(provider: ObjectInspectionProvider): ObjectInspectionProvider & {readonly protocolVersion: 1} {
  if (!provider || typeof provider !== 'object') throw new ObjectInspectionError('INVALID', 'Expected an object inspection provider');
  const version = member(provider, 'protocolVersion');
  if (version !== undefined && version !== OBJECT_INSPECTION_PROTOCOL_VERSION) throw new ObjectInspectionError('INVALID', 'Unsupported object inspection protocol version; expected 1');
  const id = member(provider, 'id'), label = member(provider, 'label');
  if (typeof id !== 'string' || !id.trim() || id.length > 200 || typeof label !== 'string' || !label.trim() || label.length > 500) throw new ObjectInspectionError('INVALID', 'Provider requires a nonempty bounded id and label');
  const required = ['isCurrent', 'list', 'inspect'] as const;
  for (const name of required) if (typeof member(provider, name) !== 'function') throw new ObjectInspectionError('INVALID', `Provider requires ${name}()`);
  for (const name of ['getObject', 'hitTest'] as const) {
    const value = member(provider, name);
    if (value !== undefined && typeof value !== 'function') throw new ObjectInspectionError('INVALID', `Provider ${name} must be a function`);
  }
  const bind = <K extends 'isCurrent' | 'list' | 'inspect' | 'getObject' | 'hitTest'>(name: K): ObjectInspectionProvider[K] => {
    const fn = member(provider, name);
    return (typeof fn === 'function' ? fn.bind(provider) : undefined) as ObjectInspectionProvider[K];
  };
  const getObject = bind('getObject'), hitTest = bind('hitTest');
  return Object.freeze({protocolVersion: OBJECT_INSPECTION_PROTOCOL_VERSION, id, label,
    isCurrent: bind('isCurrent'), list: bind('list'), inspect: bind('inspect'),
    ...(getObject ? {getObject} : {}), ...(hitTest ? {hitTest} : {}),
  });
}
