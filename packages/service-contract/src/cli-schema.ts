/** @aiPurpose Inspect CLI property paths without changing the complete native input schema. */
import type { JSONSchema } from './descriptors.js';

function supportedLookup(schema: JSONSchema, field: string): void {
  if (schema.$ref !== undefined || schema.allOf !== undefined) {
    throw new Error(`Unsupported CLI schema lookup at ${field}: $ref and allOf require explicit support`);
  }
}

function propertySchema(schema: JSONSchema, property: string, field: string): JSONSchema | undefined {
  supportedLookup(schema, field);
  const direct = Object.hasOwn(schema.properties ?? {}, property) ? schema.properties?.[property] : undefined;
  const branches = schema.anyOf ?? schema.oneOf;
  if (!branches) return direct;
  // Combining simultaneous property/composition constraints needs a separate supported model.
  if (direct || (schema.anyOf && schema.oneOf)) throw new Error(`Unsupported combined CLI property schema at ${field}`);
  const members = branches.flatMap(branch => {
    const member = propertySchema(branch, property, field);
    return member ? [member] : [];
  });
  if (members.length < 2) return members[0];
  const type = members[0]?.type;
  // A field may occur in several exclusive object branches with overlapping values.
  // Its value view uses anyOf; the complete input retains the original oneOf/anyOf.
  return { anyOf: members, ...(typeof type === 'string' && members.every(member => member.type === type) ? { type } : {}) };
}

/** @aiPurpose Find an existing dotted CLI field through direct properties or object unions. @aiUsage Return the complete leaf for explicit JSON/native validation; only traversal through references/intersections is unsupported. */
export function cliFieldSchema(schema: JSONSchema, field: string): JSONSchema | undefined {
  let current: JSONSchema | undefined = schema;
  for (const part of field.split('.')) {
    if (!part || !current) return undefined;
    current = propertySchema(current, part, field);
  }
  return current;
}

/** @aiPurpose Admit a flat-JSON destination only when every union branch is an object. */
export function isCLIObjectSchema(schema: JSONSchema | undefined, field: string): boolean {
  if (!schema) return false;
  supportedLookup(schema, field);
  if (schema.type === 'object') return true;
  const branches = schema.anyOf ?? schema.oneOf;
  return Boolean(branches?.length && branches.every(branch => isCLIObjectSchema(branch, field)));
}
