/** Public xschema observation values carried by Feedback. These describe observations and confer no authority. */
import {z} from 'zod';
import {jsonObjectSchema, nonnegativeIntegerSchema} from './records.js';

export const fieldSchema = z.array(z.union([z.string(), z.number()]));
export const observedAddressSchema = z.object({path: z.string(), part: z.union([z.object({field: fieldSchema}), z.object({heading: z.number()})]).exactOptional()});
export const pathSelectionSchema = z.object({include: z.array(z.string()), exclude: z.array(z.string())});
// File workspace configuration retains its authored ignore choice separately from query selection.
export const scopeSchema = pathSelectionSchema.extend({ignore: z.enum(['standard', 'none']).exactOptional()});
export const textRangeSchema = z.object({start_line: z.number(), start_column: z.number(), end_line: z.number(), end_column: z.number()});
export const relationEvidenceSchema = z.object({source: z.string(), raw: z.string(), fingerprint: z.string().exactOptional(), field: fieldSchema.exactOptional(),
  lines: z.tuple([z.number(), z.number()]).exactOptional(), definition_lines: z.tuple([z.number(), z.number()]).exactOptional(), range: textRangeSchema.exactOptional()});
export const diagnosticEvidenceSchema = z.union([
  relationEvidenceSchema.omit({raw: true}).extend({raw: z.string().exactOptional()}), z.object({sources: z.array(z.string())}),
]);
export const diagnosticSchema = z.object({code: z.string(), message: z.string(), subject: observedAddressSchema.exactOptional(), evidence: diagnosticEvidenceSchema.exactOptional()});
export const omissionSchema = z.object({reason: z.string(), subject: observedAddressSchema.exactOptional(), detail: z.string().exactOptional()});
export const sourceCapabilitySchema = z.enum(['entry', 'format', 'presence', 'metadata', 'text', 'markdown', 'identity']);
export const queryAttemptSchema = z.object({capability: z.enum(['discovery', ...sourceCapabilitySchema.options, 'contribution']),
  limit: z.object({name: z.string(), maximum: z.number(), unit: z.enum(['bytes', 'sources', 'rows']), scope: z.enum(['source', 'attempt', 'retained'])}),
  logical: z.object({admittedBytes: z.number().exactOptional(), requiredBytes: z.number().exactOptional(), sources: z.number().exactOptional()}).exactOptional(),
  physical: z.object({readBytes: z.number().exactOptional(), reads: z.number().exactOptional(), stats: z.number().exactOptional()}).exactOptional(), reason: z.string().exactOptional()});
export const queryErrorSchema = z.object({error: z.object({code: z.string(), message: z.string(), subject: observedAddressSchema.exactOptional(), attempt: queryAttemptSchema.exactOptional()})});
export const indexVersionSchema = z.object({index: z.object({workspace: z.string(), formatRevision: z.string()}), incarnation: z.string(), generation: nonnegativeIntegerSchema});
export const evidenceReferenceSchema = z.object({publication: indexVersionSchema, bindingRevision: z.string(), planId: z.string(), id: z.string()});
export const contextInputQualitySchema = z.object({diagnostics: z.number(), omissions: z.number(), omittedDiagnostics: z.number(), omittedOmissions: z.number(), ignoreSources: z.number().exactOptional(), omittedIgnoreSources: z.number().exactOptional()});
export const queryProvenanceSchema = z.discriminatedUnion('kind', [
  z.object({kind: z.literal('query-inputs'), tables: z.array(z.string()), sources: z.array(z.object({subject: observedAddressSchema, fingerprint: z.string().exactOptional()}))}),
  z.object({kind: z.literal('query-input-reference'), tables: z.array(z.string()), reference: evidenceReferenceSchema}),
]);
export const observationReceiptSchema = z.object({contextId: z.string(), epoch: z.string(), generation: z.number(), verification: z.enum(['reconcile', 'known-paths', 'dependencies']), selection: pathSelectionSchema, publication: indexVersionSchema.nullable(),
  startedAt: z.string(), completedAt: z.string(), invalidationStart: z.number(), invalidationEnd: z.number(), sourceComplete: z.boolean(), sourceCount: z.number(),
  work: z.object({source: z.record(z.string(), z.number()), projection: z.record(z.string(), z.number())})});
export const sourceSelectionSchema = z.discriminatedUnion('kind', [
  z.object({kind: z.literal('scope')}), z.object({kind: z.literal('paths'), paths: z.array(z.string())}),
  z.object({kind: z.literal('metadata-candidates')}), z.object({kind: z.literal('markdown-candidates')}), z.object({kind: z.literal('contribution'), name: z.string()}),
]);
export const populationSchema = z.discriminatedUnion('kind', [z.object({kind: z.literal('scope')}), z.object({kind: z.literal('schemas'), schemas: z.array(z.string())})]);
export const sourceRequirementSchema = z.object({select: sourceSelectionSchema, capabilities: z.array(sourceCapabilitySchema)});
export const relationPlanSchema = z.object({id: z.string(), epoch: z.string(), definitionToken: z.string(), output: z.discriminatedUnion('kind', [
  z.object({kind: z.literal('all')}), z.object({kind: z.literal('surface'), name: z.string(), members: z.array(z.string()), endpoints: z.string().exactOptional()}),
]), sourceSchemas: z.array(z.string()).exactOptional(), closure: z.array(z.string()), checks: z.array(z.number()), mode: z.enum(['generic', 'declared', 'full-fallback']),
  providerInput: z.enum(['none', 'metadata', 'complete']), fallback: z.array(z.object({provider: z.number(), reason: z.enum(['unknown-projection', 'unknown-check'])}))});
export const sourceRequirementsSchema = z.object({population: populationSchema.exactOptional(), discovery: z.boolean(), completeSource: z.boolean(), inputs: z.array(sourceRequirementSchema), relations: z.boolean(), relationPlans: z.array(relationPlanSchema).exactOptional()});
export const capabilityCountsSchema = z.object({total: z.number().nullable(), requested: z.number(), available: z.number(), notRequested: z.number(), notApplicable: z.number(), unavailable: z.number()});
export const queryObservationEvidenceSchema = z.object({population: populationSchema.exactOptional(),
  discoveryWork: z.object({traversed: z.number(), candidates: z.number(), retained: z.number(), endpoints: z.number(), inputBytes: z.number()}).exactOptional(),
  discovery: z.enum(['complete', 'partial', 'not-observed']), requirements: z.enum(['complete', 'partial', 'unknown']), content: z.enum(['complete', 'partial', 'not-observed']),
  pending: z.number(), sources: z.number().nullable(), capabilities: z.object({entry: capabilityCountsSchema, format: capabilityCountsSchema, presence: capabilityCountsSchema, metadata: capabilityCountsSchema, text: capabilityCountsSchema, markdown: capabilityCountsSchema, identity: capabilityCountsSchema}),
  reasons: z.array(z.object({code: z.string(), count: z.number(), capability: sourceCapabilitySchema.exactOptional()})), omittedReasons: z.number(),
  relations: z.array(z.object({planId: z.string(), state: z.enum(['complete', 'partial', 'not-observed'])})).exactOptional(),
  selection: pathSelectionSchema, demand: sourceRequirementsSchema, publication: indexVersionSchema.nullable(), generation: z.number()});
export const currentQueryObservationSchema = z.object({read: z.enum(['current-observation', 'snapshot']), publication: indexVersionSchema.nullable(), logicalProjectionBytes: nonnegativeIntegerSchema,
  invalidationRevision: z.number(), stale: z.boolean(), receipt: observationReceiptSchema, evidence: queryObservationEvidenceSchema,
  inputReference: evidenceReferenceSchema.exactOptional(), inputQuality: contextInputQualitySchema.exactOptional()});
export const resolutionSchema = z.enum(['resolved', 'external', 'missing', 'unscanned', 'invalid', 'conflict', 'unsupported']);
export const relationSchema = z.object({from: observedAddressSchema, relation: z.string(), to: z.union([observedAddressSchema, z.object({uri: z.string()}), z.object({unresolved: z.string()})]),
  resolution: resolutionSchema, evidence: relationEvidenceSchema, depth: nonnegativeIntegerSchema, target_fingerprint: z.string().exactOptional(), attributes: jsonObjectSchema.exactOptional()});
export type FeedbackQueryObservation = z.infer<typeof currentQueryObservationSchema>;
