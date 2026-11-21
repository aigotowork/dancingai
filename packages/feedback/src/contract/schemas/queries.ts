/** Query payloads retain bound observations and gaps; JSON evidence belongs to the query owner. */
import {z} from 'zod';
import {addressSchema, currentReadSchema, currentRecordSchema, nonnegativeIntegerSchema, positiveIntegerSchema} from './records.js';
import {pathSelectionSchema, diagnosticSchema, omissionSchema, resolutionSchema, relationSchema, queryErrorSchema, queryProvenanceSchema, contextInputQualitySchema, currentQueryObservationSchema} from './evidence.js';

export const queryOptionsSchema = z.strictObject({refresh: z.literal('force').exactOptional(), limit: positiveIntegerSchema.exactOptional()});
export const coverageSchema = z.object({
  selection: pathSelectionSchema, complete: z.boolean(), truncated: z.boolean(), observation: z.enum(['per-file', 'database']),
  formats: z.array(z.string()), omissions: z.array(omissionSchema),
  ignore: z.object({policy: z.enum(['standard', 'none']), sources: z.array(z.object({path: z.string(), fingerprint: z.string()}))}),
  freshness: z.enum(['content-verified', 'metadata-validated', 'git-worktree-observed', 'database-read']),
  change_detection: z.enum(['filesystem', 'git-assisted', 'database']),
});
export const responseMatchSchema = z.object({address: z.string(), read: currentReadSchema, replyTo: relationSchema});
/** Keep typed xschema observation details intact; no evidence grants write authority. */
export const queryResponseSchema = <T extends z.ZodType>(item: T) => z.union([z.object({
  items: z.array(item), coverage: coverageSchema, diagnostics: z.array(diagnosticSchema), provenance: queryProvenanceSchema.exactOptional(),
  direct: z.object({kind: z.literal('direct'), paths: z.array(z.string())}).exactOptional(),
  embeddedResponses: z.array(responseMatchSchema).exactOptional(), inputQuality: contextInputQualitySchema.exactOptional(),
  relations: z.object({validity: z.enum(['unchecked', 'valid', 'invalid', 'incomplete'])}),
  observations: z.array(currentQueryObservationSchema).exactOptional(),
}), queryErrorSchema]);
export const currentSummarySelectionSchema = z.union([
  z.strictObject({kind: z.literal('records'), schema: z.enum(['feedback-annotation', 'feedback-response', 'feedback-resource', 'feedback-review']).exactOptional()}),
  z.strictObject({kind: z.literal('annotations'), match: z.enum(['all', 'project'])}),
  z.strictObject({kind: z.literal('annotations'), match: z.enum(['file', 'context']), file: z.string()}),
  z.strictObject({kind: z.literal('annotations'), match: z.enum(['directory', 'subtree']), directory: z.string()}),
]);
export const currentRecordSummarySchema = z.object({
  kind: z.literal('summary'), address: z.string(), schema: z.enum(['feedback-annotation', 'feedback-response', 'feedback-resource', 'feedback-review']),
  fingerprint: z.string().exactOptional(), model: z.enum(['unmodeled', 'supported', 'unsupported', 'invalid', 'conflict', 'unscanned']),
  title: z.string().exactOptional(), description: z.string().exactOptional(), status: z.string().exactOptional(), author: z.string().exactOptional(), role: z.string().exactOptional(), created_at: z.string().exactOptional(),
  resourceCount: nonnegativeIntegerSchema.exactOptional(), preview: z.object({text: z.string(), truncated: z.boolean()}).exactOptional(),
  omittedFields: z.array(z.enum(['title', 'description', 'status', 'author', 'role', 'created_at', 'preview', 'target.ref', 'target.address'])),
  target: z.object({kind: z.enum(['file', 'resource', 'directory']).exactOptional(), ref: z.string().exactOptional(), address: z.string().exactOptional(), resolution: z.union([resolutionSchema, z.literal('unchecked')])}).exactOptional(),
  applicability: z.enum(['direct', 'scope']).exactOptional(),
});
export const annotationMatchSchema = z.object({address: z.string(), read: currentReadSchema, applicability: z.enum(['direct', 'scope']), target: relationSchema});
export const reviewMemberSchema = z.object({position: nonnegativeIntegerSchema, ref: z.string(), relation: relationSchema, read: currentReadSchema});
export const currentDiscussionSchema = z.object({record: queryResponseSchema(currentReadSchema), responses: queryResponseSchema(responseMatchSchema)});
export const directoryQuerySchema = queryOptionsSchema.extend({directory: z.string(), recursive: z.boolean().exactOptional(), schema: currentRecordSummarySchema.shape.schema.exactOptional()});
export const materialsSchema = z.object({
  record: queryResponseSchema(currentReadSchema), complete: z.boolean(),
  items: z.array(z.object({owner: z.string(), field: z.string(), ref: z.string(), address: z.string().exactOptional(), uri: z.string().exactOptional(),
    state: z.enum(['record', 'file', 'blob', 'directory', 'external', 'unavailable']), record: currentRecordSchema.exactOptional(), content: z.string().exactOptional(),
    diagnostics: z.array(diagnosticSchema), coverage: coverageSchema.exactOptional()})),
});
export const addressInputSchema = z.strictObject({address: addressSchema});
export const readInputSchema = addressInputSchema.extend({options: queryOptionsSchema.exactOptional()});
export type FeedbackDiscussion = z.infer<typeof currentDiscussionSchema>;
export type FeedbackRecordSummary = z.infer<typeof currentRecordSummarySchema>;
