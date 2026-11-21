/** @aiPurpose Declare finite current Annotation rounds without event history or consumer acknowledgements. */
import {z} from 'zod';
import {coverageSchema, currentRecordSummarySchema} from '../queries.js';
import {diagnosticSchema, currentQueryObservationSchema} from '../evidence.js';

/** @aiPurpose Select exact open-vocabulary statuses and a literal record namespace. @aiUsage Omitted statuses means ['open']; omitted prefix means the owner's admitted population. Normalized selection JSON is limited to 8192 UTF-8 bytes so every valid selection fits a continuation. Neither field grants authority. */
export const feedbackObservationSelectionSchema = z.strictObject({
  statuses: z.array(z.string().min(1).max(16384)).min(1).max(32).exactOptional(),
  prefix: z.string().max(16384).exactOptional(),
}).refine(value => new TextEncoder().encode(JSON.stringify([[...new Set(value.statuses ?? ['open'])].sort(), value.prefix ?? ''])).byteLength <= 8192,
  'Normalized observation selection exceeds 8192 UTF-8 bytes.');
/** @aiPurpose Independently bound returned summaries, examined annotations and the complete JSON page. @aiUsage Defaults are 50 items, 200 examined annotations and 262144 bytes; source maintenance has the owner's separate finite source budgets. */
export const feedbackObservationLimitsSchema = z.strictObject({
  maxItems: z.number().int().min(1).max(500).exactOptional(),
  maxScanned: z.number().int().min(1).max(1000).exactOptional(),
  maxBytes: z.number().int().min(1024).max(4194304).exactOptional(),
});
/** @aiPurpose Start or continue a short read of the current work population. @aiUsage Continuation is opaque and owner/scope/selection bound; omit it for a new round, including after reset. */
export const feedbackObservationInputSchema = z.strictObject({
  selection: feedbackObservationSelectionSchema.exactOptional(),
  continuation: z.string().min(1).max(131072).exactOptional(),
  limits: feedbackObservationLimitsSchema.exactOptional(),
});
const binding = z.object({epoch: z.string(), scope: z.string()});
/** @aiPurpose Preserve a page's real source gaps separately from its traversal position. @aiUsage roundEnd ends this traversal only; coverage never establishes a fixed snapshot or authorizes deletion. Re-read full records before processing. */
export const feedbackObservationResultSchema = z.discriminatedUnion('state', [
  z.object({state: z.literal('page'), items: z.array(currentRecordSummarySchema), continuation: z.string().exactOptional(),
    roundEnd: z.boolean(), scanned: z.number().int().nonnegative(), observedAt: z.string(), binding,
    coverage: coverageSchema, diagnostics: z.array(diagnosticSchema), observations: z.array(currentQueryObservationSchema).exactOptional()}),
  z.object({state: z.literal('reset'), reason: z.enum(['invalid_continuation', 'binding_changed']), binding}),
  z.object({state: z.literal('error'), code: z.enum(['invalid_request', 'budget_exceeded', 'source_unavailable', 'cancelled', 'closed']), message: z.string()}),
]);
/** @aiPurpose Publish the authoritative caller input. @aiUsage Use signal and host admission through native call options, never JSON fields. */
export type FeedbackObservationInput = z.input<typeof feedbackObservationInputSchema>;
/** @aiPurpose Publish the authoritative read result. @aiUsage Handle reset/error before advancing local progress. */
export type FeedbackObservationResult = z.output<typeof feedbackObservationResultSchema>;
