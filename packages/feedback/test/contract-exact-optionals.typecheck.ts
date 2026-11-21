/** Compile against public declarations with exactOptionalPropertyTypes both false and true. */
import type {z} from 'zod';
import type {FeedbackOutputs} from '@dancingai/feedback/contract';
import type {annotationSchema, responseSchema, resourceSchema, reviewSchema, currentRecordSummarySchema} from '@dancingai/feedback/contract/schemas';
import type {CurrentDraft, CurrentMetadata, CurrentRecord, JsonObject} from '@dancingai/feedback/model';
import type {CurrentDiscussion, CurrentQueryResponse, CurrentRead, CurrentRecordSummary, AnnotationMatch, ReviewMember, ResponseMatch} from '@dancingai/feedback/service';

type Assignable<T extends U, U> = T;
export type ReadPayload = Assignable<FeedbackOutputs['records']['read'], CurrentQueryResponse<CurrentRead>>;
export type SummaryPayload = Assignable<FeedbackOutputs['records']['summaries'], CurrentQueryResponse<CurrentRecordSummary>>;
export type AnnotationPayload = Assignable<FeedbackOutputs['annotations']['forFile'], CurrentQueryResponse<AnnotationMatch>>;
export type ResponsePayload = Assignable<FeedbackOutputs['discussion']['responses'], CurrentQueryResponse<ResponseMatch>>;
export type DiscussionPayload = Assignable<FeedbackOutputs['discussion']['read'], CurrentDiscussion>;
export type ReviewPayload = Assignable<FeedbackOutputs['reviews']['members'], CurrentQueryResponse<ReviewMember>>;
type Metadata = z.output<typeof annotationSchema> | z.output<typeof responseSchema> | z.output<typeof resourceSchema> | z.output<typeof reviewSchema>;
export type NativeMetadata = Assignable<Metadata, CurrentMetadata>;
export type JsonMetadata = Assignable<Metadata, JsonObject>;
export type NativeRecord = Assignable<{address: string; content: string; metadata: Metadata}, CurrentRecord>;
export type NativeDraft = Assignable<{content: string; metadata: Metadata}, CurrentDraft>;
export type JsonExtensions = Assignable<Metadata[string], JsonObject[string]>;

export const minimalSummary: z.output<typeof currentRecordSummarySchema> = {
  kind: 'summary', address: 'one.yaml', schema: 'feedback-annotation', model: 'supported', omittedFields: [],
};
export const nativeSummary: CurrentRecordSummary = minimalSummary;
export const summaryWithTarget: z.output<typeof currentRecordSummarySchema> = {
  ...minimalSummary, fingerprint: 'observed', title: 'Review', resourceCount: 0,
  target: {kind: 'directory', ref: '.', address: '.', resolution: 'resolved'},
};
export const annotation: z.input<typeof annotationSchema> = {
  schema: 'feedback-annotation', status: 'open', target: {kind: 'directory', ref: '.'},
  title: 'Review', priority: 'high', tags: ['source'], custom: {retained: [1, null, true]},
};
// @ts-expect-error JSON extension values cannot be undefined.
export const undefinedExtension: z.input<typeof annotationSchema> = {...annotation, custom: undefined};
// @ts-expect-error An optional JSON field must have a valid value when present.
export const undefinedTitle: z.input<typeof annotationSchema> = {...annotation, title: undefined};
