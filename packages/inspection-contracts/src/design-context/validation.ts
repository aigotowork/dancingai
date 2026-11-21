import type { z } from 'zod';
import type { DesignBindingIndex, DesignManifest, DesignPublication, DesignValidation } from './contracts.js';
import { designBindingIndexSchema, designManifestSchema, designPublicationSchema } from './schema.js';

export function validateValue<T>(schema: z.ZodType<T>, input: unknown): DesignValidation<T> {
  try {
    const result = schema.safeParse(input);
    return result.success ? {status: 'valid', value: result.data} : {
      status: 'invalid', issues: result.error.issues.map(issue => ({
        path: '/' + issue.path.map(part => String(part).replace(/~/g, '~0').replace(/\//g, '~1')).join('/'),
        code: issue.code, message: issue.message,
      })),
    };
  } catch {
    return {status: 'invalid', issues: [{path: '/', code: 'invalid_input', message: 'Input must be finite JSON data'}]};
  }
}
export function validateDesignManifest(input: unknown): DesignValidation<DesignManifest> {
  return validateValue(designManifestSchema, input);
}
export function validateDesignBindingIndex(input: unknown, manifest?: DesignManifest): DesignValidation<DesignBindingIndex> {
  if (manifest === undefined) return validateValue(designBindingIndexSchema, input);
  const publication = validateDesignPublication({manifest, bindings: input});
  if (publication.status === 'invalid') return publication;
  // The explicit input must be an index; missing optional publication input is not a valid index.
  return validateValue(designBindingIndexSchema, publication.value.bindings);
}
export function validateDesignPublication(input: unknown): DesignValidation<DesignPublication> {
  return validateValue(designPublicationSchema, input);
}
