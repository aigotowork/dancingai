import {describeInspectionObject, type NativeObjectDescription, type NativeMethodDescription} from './contracts.js';

type MethodName<T> = {[K in keyof T]-?: T[K] extends (...args: any[]) => unknown ? K : never}[keyof T] & string;
export type TypedObjectDescription<T> = Omit<NativeObjectDescription, 'methods'> & {
  readonly methods?: readonly (Omit<NativeMethodDescription, 'name'> & {readonly name: MethodName<T>})[];
};
/** Attach only descriptive metadata; all calls still use the original object's methods. */
export function defineObjectDescription<T extends object>(object: T, description: TypedObjectDescription<NoInfer<T>>): T {
  Object.defineProperty(object, describeInspectionObject, {value: () => description, configurable: true});
  return object;
}

/** Shallow descriptor discovery: no property getter calls, value traversal or method execution. */
export function describeObject(object: object): NativeObjectDescription & {
  readonly basis: 'object-described' | 'shallow-reflection';
  readonly fields: readonly {name: string; kind: string; readable: boolean; writable: boolean}[];
  readonly methods: NonNullable<NativeObjectDescription['methods']>;
} {
  const fields = Object.entries(Object.getOwnPropertyDescriptors(object)).slice(0, 200).map(([name, descriptor]) => ({
    name, kind: 'value' in descriptor ? typeof descriptor.value : 'accessor',
    readable: 'value' in descriptor, writable: 'value' in descriptor ? !!descriptor.writable : !!descriptor.set,
  }));
  const methods: {name: string}[] = [], seen = new Set<string>();
  let cursor: object | null = object, explicit: PropertyDescriptor | undefined;
  for (let depth = 0; cursor && cursor !== Object.prototype && depth < 8; depth++, cursor = Object.getPrototypeOf(cursor)) {
    explicit ??= Object.getOwnPropertyDescriptor(cursor, describeInspectionObject);
    for (const [name, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(cursor))) {
      if (name === 'constructor' || seen.has(name)) continue;
      seen.add(name);
      if ('value' in descriptor && typeof descriptor.value === 'function' && methods.length < 200) methods.push({name});
    }
  }
  if (explicit && 'value' in explicit && typeof explicit.value === 'function') {
    const metadata = explicit.value.call(object) as NativeObjectDescription;
    // Copy only the description contract. Application-owned methods remain on the native object.
    return {basis: 'object-described' as const, fields, methods: metadata.methods ?? methods,
      ...(metadata.label === undefined ? {} : {label: metadata.label}),
      ...(metadata.type === undefined ? {} : {type: metadata.type}),
      ...(metadata.description === undefined ? {} : {description: metadata.description})};
  }
  return {basis: 'shallow-reflection' as const, type: Array.isArray(object) ? 'Array' : 'Object', fields, methods};
}
