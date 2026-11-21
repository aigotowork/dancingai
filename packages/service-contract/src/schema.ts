/** @aiPurpose Keep strict official Zod conversion and limitation diagnostics consistent across operation and host schemas. */
import type { AnySchema } from '@orpc/contract';
import { toJSONSchema, type ZodType } from 'zod';
import type { JSONSchema, ProjectionDiagnostic } from './descriptors.js';

/** @aiPurpose Supply an owner-defined strict conversion seam. @aiUsage Converter must preserve canonical schemas and throw for unsupported nodes; native validation stays authoritative. */
export type SchemaProjectionOptions = {convert?: (schema: ZodType, io: 'input' | 'output') => JSONSchema};

/** @aiPurpose Convert a native schema and append limitations. @aiUsage Package-internal; public callers use operation projections. */
export function projectSchema(schema: AnySchema | undefined, io: 'input' | 'output', operationId: string, location: string, diagnostics: ProjectionDiagnostic[], options: SchemaProjectionOptions = {}): JSONSchema | undefined {
  if (!schema) return undefined;
  if (!('_zod' in schema)) {
    diagnostics.push({ operationId, severity: 'error', code: 'unsupported-schema', location, message: 'Schema is not Zod 4; a type-only or arbitrary Standard Schema cannot supply JSON Schema.' });
    return undefined;
  }
  try {
    if (options.convert) return options.convert(schema as ZodType, io);
    return toJSONSchema(schema as ZodType, {
      target: 'draft-2020-12', io, unrepresentable: 'throw',
      override: ({ zodSchema, path }) => {
        // Zod exposes checks here but its converter cannot encode custom predicates.
        const checks = zodSchema._zod.def.checks ?? [];
        if (checks.some(check => check._zod.def.check === 'custom')) {
          diagnostics.push({ operationId, severity: 'warning', code: 'custom-refinement', location: [location, ...path].join('.'), message: 'Custom refinement requires live validation; JSON Schema does not express its predicate.' });
        }
      },
    }) as JSONSchema;
  } catch (error) {
    diagnostics.push({ operationId, severity: 'error', code: 'unrepresentable-schema', location, message: error instanceof Error ? error.message : String(error) });
    return undefined;
  }
}
