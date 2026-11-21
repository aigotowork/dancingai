/** Native common-feedback commands over the existing Inspection scope and identity. */
import {z} from 'zod';
import {InspectionHandlingRequestSchema, InspectionReplyRequestSchema} from '../../values/inspection-annotation.js';
import {InspectionAnnotationSchema} from '../schema/inspection-annotation.js';
import {currentRecordSchema, responseSchema} from '@dancingai/feedback/contract/schemas';
import {RPC_METHODS} from '../transport/catalog.js';

export const GetInspectionAnnotationParamsSchema = z.strictObject({issueId: z.string().min(1).max(256)});
export const HandleInspectionAnnotationParamsSchema = GetInspectionAnnotationParamsSchema.extend({request: InspectionHandlingRequestSchema});
export const ReplyInspectionAnnotationParamsSchema = GetInspectionAnnotationParamsSchema.extend({request: InspectionReplyRequestSchema});
const response = currentRecordSchema.extend({metadata: responseSchema});
export const InspectionAnnotationResultSchema = z.strictObject({
  issueId: z.string(), scope: z.strictObject({projectId: z.string(), sessionId: z.string()}),
  result: z.union([
    z.strictObject({status: z.enum(['found', 'updated', 'unchanged']), value: InspectionAnnotationSchema}),
    z.strictObject({status: z.enum(['created', 'existing']), value: InspectionAnnotationSchema, response}),
    z.strictObject({status: z.literal('not-found')}),
    z.strictObject({status: z.literal('conflict'), message: z.string()}),
    z.strictObject({status: z.literal('unavailable'), message: z.string()}),
  ]),
});
export type InspectionAnnotationResult = z.infer<typeof InspectionAnnotationResultSchema>;
export function isInspectionAnnotationMethod(method: string) {
  return method === RPC_METHODS.getInspectionAnnotation || method === RPC_METHODS.handleInspectionAnnotation || method === RPC_METHODS.replyInspectionAnnotation;
}
export function correlateInspectionAnnotation(value: unknown, issueId: string, context: {sessionId?: string | undefined; projectId?: string | undefined}) {
  const parsed = InspectionAnnotationResultSchema.safeParse(value);
  if (!parsed.success || parsed.data.issueId !== issueId || parsed.data.scope.sessionId !== context.sessionId || context.projectId !== undefined && parsed.data.scope.projectId !== context.projectId) return false;
  const result = parsed.data.result;
  return !('value' in result) || result.value.annotation.address === issueId && result.value.context.scope.projectId === parsed.data.scope.projectId && result.value.context.scope.sessionId === parsed.data.scope.sessionId;
}
