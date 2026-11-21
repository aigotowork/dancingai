/** @aiPurpose Register finite modules and encode exact inert object locations without resolving authority. */
import type { LocationResolution, ObjectLocation, WorkbenchModule } from './contracts.ts';

type Registered = {
  readonly id: string;
  readonly label: string;
  read(source: string, value: unknown): LocationResolution;
  encode(value: unknown): unknown;
  key(value: unknown): string;
};
const prefix = '#workbench/v1/';
const text = (value: unknown): value is string => typeof value === 'string' && value.length > 0;

/** @aiPurpose Construct an original typed location. @aiUsage source is a configured identity, not a path grant; validation and canonical identity remain module-owned. */
export function objectLocation<L>(module: WorkbenchModule<L>, source: string, locator: L): ObjectLocation<L> {
  if (!text(module.id) || !text(source)) throw new Error('Module and source identities must be nonempty');
  const result = module.codec.decode(locator);
  if (result.kind === 'invalid') throw new Error(result.message);
  return Object.freeze({ module: module.id, source, locator: result.locator });
}

/** @aiPurpose Narrow an opened object through its original module codec. @aiUsage A different module or invalid locator returns undefined; no read or admission occurs. */
export function moduleLocation<L>(module: WorkbenchModule<L>, location: ObjectLocation): ObjectLocation<L> | undefined {
  if (module.id !== location.module || !text(location.source)) return undefined;
  const result = module.codec.decode(location.locator);
  return result.kind === 'valid' ? { module: module.id, source: location.source, locator: result.locator } : undefined;
}

/** @aiPurpose Explicitly assemble location codecs while retaining typed services outside the registry. @aiUsage Register each module once; failures can be placed in navigation history and returned from. */
export function createModuleRegistry() {
  const modules = new Map<string, Registered>();
  function register<L>(module: WorkbenchModule<L>): void {
    if (!text(module.id) || modules.has(module.id)) throw new Error(`Duplicate or empty module: ${module.id}`);
    const validated = (value: unknown): L => {
      const result = module.codec.decode(value);
      if (result.kind === 'invalid') throw new Error(result.message);
      return result.locator;
    };
    modules.set(module.id, {
      id: module.id, label: module.label,
      read: (source, value) => ({ kind: 'located', location: objectLocation(module, source, validated(value)) }),
      encode: value => module.codec.encode(validated(value)),
      key: value => module.codec.key(validated(value)),
    });
  }
  function resolve(location: ObjectLocation): LocationResolution {
    const module = modules.get(location.module);
    if (!module) return { kind: 'module_unavailable', module: location.module };
    try { return module.read(location.source, location.locator); }
    catch (error) { return invalid(error); }
  }
  function encode(location: ObjectLocation): string {
    const module = modules.get(location.module);
    if (!module || !text(location.source)) throw new Error('Cannot encode unavailable module or empty source');
    const payload = JSON.stringify(module.encode(location.locator));
    if (payload === undefined) throw new Error('Locator codec did not produce JSON');
    return prefix + [location.module, location.source, payload].map(encodeURIComponent).join('/');
  }
  function decode(link: string): LocationResolution {
    if (!link.startsWith(prefix)) return { kind: 'invalid', message: 'Unsupported workbench link' };
    try {
      const parts = link.slice(prefix.length).split('/').map(decodeURIComponent);
      if (parts.length !== 3 || !parts.every(text)) return { kind: 'invalid', message: 'Incomplete workbench link' };
      return resolve({ module: parts[0]!, source: parts[1]!, locator: JSON.parse(parts[2]!) });
    } catch (error) { return invalid(error); }
  }
  function key(location: ObjectLocation): string {
    const module = modules.get(location.module);
    if (!module || !text(location.source)) throw new Error('Cannot identify unavailable module or empty source');
    return JSON.stringify([location.module, location.source, module.key(location.locator)]);
  }
  return { register, resolve, encode, decode, key, list: () => [...modules.values()].map(({ id, label }) => ({ id, label })) };
}

function invalid(error: unknown): LocationResolution {
  return { kind: 'invalid', message: error instanceof Error ? error.message : 'Invalid locator' };
}
