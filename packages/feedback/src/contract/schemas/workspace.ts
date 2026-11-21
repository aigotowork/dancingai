import {z} from 'zod';
import {nonnegativeIntegerSchema, positiveIntegerSchema} from './records.js';
import {scopeSchema} from './evidence.js';

export const filePlacementSchema = z.object({base: z.enum(['target-directory', 'scope-directory']), directory: z.string(), filename_prefix: z.string(),
  format: z.enum(['auto', 'markdown', 'yaml']), markdown_threshold: nonnegativeIntegerSchema.optional()});
export const fileLocationSchema = z.object({directory: z.string(), filename_prefix: z.string()});
/** File policy remains visible when supplied; SQLite returns only its real workspace root. */
export const feedbackWorkspaceSchema = z.object({root: z.string(), rootAlias: z.string().optional(), configFile: z.string().optional(),
  placement: filePlacementSchema.optional(), rules: z.array(z.object({scope: z.string(), placement: filePlacementSchema})).optional(),
  scan: scopeSchema.extend({ignore: z.enum(['standard', 'none'])}).optional(), locations: z.array(fileLocationSchema).optional()});
export const feedbackStorageSchema = z.discriminatedUnion('kind', [
  z.object({kind: z.literal('files')}), z.object({kind: z.literal('sqlite'), database: z.string(), busyTimeoutMs: positiveIntegerSchema.optional()}),
]);
