/** @aiPurpose Define source coordinates shared by Page, Feedback, and the CI artifact registry. */
import {z} from 'zod';

export const sourceBuildSchema = z.strictObject({projectId: z.string().regex(/^[A-Za-z0-9_-]{1,256}$/), buildId: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/)});
const line = z.number().int().min(1).max(100_000_000), column = z.number().int().min(0).max(100_000_000);
const path = z.string().min(1).max(2048).refine(value => !/[\\:\x00-\x1f\x7f]/.test(value) && value.split('/').every(part => !!part && part !== '.' && part !== '..'), 'Expected a repository relative path');
export const sourceScriptUrlSchema = z.string().max(2048).refine(value => {
  try {const url = new URL(value); return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password && !url.hash && url.href === value;} catch {return false;}
}, 'Expected the exact public HTTP(S) script URL');
export const originalSourceLocationSchema = z.strictObject({file: path, line, column: column.optional()});
export const sourceEvidenceSchema = z.discriminatedUnion('kind', [
    z.strictObject({kind: z.literal('original'), location: originalSourceLocationSchema, basis: z.enum(['component', 'object-create', 'object-definition', 'object-render', 'application'])}),
    z.strictObject({kind: z.literal('generated'), script: sourceScriptUrlSchema, line, column, build: sourceBuildSchema.optional()}),
    z.strictObject({kind: z.literal('unavailable')}),
]);
export const feedbackSourceEvidenceSchema = z.strictObject({markerId: z.number().int().positive(), evidence: sourceEvidenceSchema});
export const feedbackSourceCaptureSchema = z.strictObject({positions: z.array(feedbackSourceEvidenceSchema).min(1).max(16)});
export const feedbackSourceResolutionSchema = z.strictObject({
  markerId: z.number().int().positive(),
  build: sourceBuildSchema.optional(),
  outcome: z.discriminatedUnion('state', [
    z.strictObject({state: z.literal('located'), location: originalSourceLocationSchema, basis: z.enum(['component', 'object-create', 'object-definition', 'object-render', 'application', 'source-map'])}),
    z.strictObject({state: z.enum(['no-position', 'no-build', 'unregistered-project', 'missing-build', 'unknown-script', 'unmapped', 'unavailable'])}),
  ]),
});
export const sourcePublicationPath = 'api/v1/source-builds';
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const map = z.strictObject({
  version: z.literal(3), sources: z.array(path.nullable()).min(1).max(20000),
  names: z.array(z.string().max(512)).max(150000), mappings: z.string().min(1).max(8 * 1024 * 1024).regex(/^[A-Za-z0-9+/,;]+$/),
});
export const sourceBuildPublicationSchema = sourceBuildSchema.extend({
  commit: z.string().regex(/^[a-f0-9]{7,64}$/).optional(),
  scripts: z.array(z.strictObject({url: sourceScriptUrlSchema, sha256: digest, map})).min(1).max(256),
}).refine(value => new Set(value.scripts.map(script => script.url)).size === value.scripts.length, 'Duplicate deployed script URL');
export const sourceBuildSummarySchema = sourceBuildSchema.extend({
  commit: z.string().regex(/^[a-f0-9]{7,64}$/).optional(),
  publishedAt: z.iso.datetime().nullable(),
  scripts: z.number().int().positive().max(256),
});
export type SourceBuildSummary = z.infer<typeof sourceBuildSummarySchema>;
export const sourceBuildCursorSchema = sourceBuildSummarySchema.pick({buildId: true, publishedAt: true});
export type SourceBuildCursor = z.infer<typeof sourceBuildCursorSchema>;
export const sourceBuildReceiptSchema = sourceBuildSchema.extend({state: z.enum(['published', 'unchanged']), scripts: z.number().int().positive()});

export type SourceBuild = z.infer<typeof sourceBuildSchema>;
export type SourceEvidence = z.infer<typeof sourceEvidenceSchema>;
export type FeedbackSourceCapture = z.infer<typeof feedbackSourceCaptureSchema>;
export type FeedbackSourceEvidence = z.infer<typeof feedbackSourceEvidenceSchema>;
export type FeedbackSourceResolution = z.infer<typeof feedbackSourceResolutionSchema>;
export type SourceBuildPublication = z.infer<typeof sourceBuildPublicationSchema>;

/** @aiPurpose Return original evidence directly, including when no map registry is configured. @aiUsage A registry handles generated evidence separately. */
export function directResolution(markerId: number, evidence: FeedbackSourceCapture['positions'][number]['evidence']): FeedbackSourceResolution {
  if (evidence.kind === 'original') return {markerId, outcome: {state: 'located', basis: evidence.basis, location: evidence.location}};
  if (evidence.kind === 'unavailable') return {markerId, outcome: {state: 'no-position'}};
  return evidence.build ? {markerId, build: evidence.build, outcome: {state: 'unregistered-project'}} : {markerId, outcome: {state: 'no-build'}};
}
