import type { DesignSourceMapReference } from './contracts.js';
import { designSourceMapReferenceSchema } from './schema.js';

export function createDesignSourceMapReference(input: DesignSourceMapReference): DesignSourceMapReference {
  return designSourceMapReferenceSchema.parse(input);
}
/** Optional bridge only; preserves map fields without reading or exposing source content. */
export function attachDesignSourceMapReference(map: unknown, reference: DesignSourceMapReference): Record<string, unknown> {
  if (!map || typeof map !== 'object' || Array.isArray(map) || (map as {version?: unknown}).version !== 3)
    throw new TypeError('Expected a version 3 Source Map object');
  return {...map, x_inspection_design: createDesignSourceMapReference(reference)};
}
