import {z} from 'zod';
import {annotationRecordSchema, currentRecordSchema, resourceRecordSchema, responseSchema} from '@dancingai/feedback/contract/schemas';
import {FeedbackAnnotationState, checkCurrentRecord, logicalFeedbackIdentity, canonicalJson} from '@dancingai/feedback/model';
/** Common business records with immutable, consumer-typed Inspection capture facts. */
import type {FeedbackAnnotation, FeedbackRecord, FeedbackResource, FeedbackResponse} from '@dancingai/feedback/model';

/** Executable common envelope; each capture consumer supplies its native Context schema. */
export const InspectionAnnotationValueSchema = z.strictObject({
  schema: z.literal('inspection-annotation/1'), annotation: annotationRecordSchema, context: z.unknown(),
  revision: z.number().int().nonnegative(), createdAt: z.number().nonnegative(),
  resolution: z.strictObject({resolvedAt: z.number().nonnegative().optional(), resolvedBy: z.string().optional(), note: z.string().optional()}).optional(),
  resources: z.array(resourceRecordSchema).max(100), responses: z.array(currentRecordSchema.extend({metadata: responseSchema})).max(256),
});
export type InspectionAnnotation<Context> = Omit<z.infer<typeof InspectionAnnotationValueSchema>, 'context'> & {readonly context: Context};

export interface InspectionOpinion {
  readonly content: string;
  readonly severity: 'bug' | 'suggestion' | 'question';
  readonly author?: string;
}

export function captureInspectionAnnotation<C>(input: {
  id: string; context: C; revision: number; createdAt: number; target: string;
  opinion?: InspectionOpinion | undefined;
  resolution: {status: 'open' | 'resolved'; resolvedAt?: number | undefined; resolvedBy?: string | undefined; note?: string | undefined};
  resources?: readonly FeedbackRecord<FeedbackResource>[] | undefined;
}): InspectionAnnotation<C> {
  const {status} = input.resolution;
  const details = resolutionDetails(input.resolution);
  const targetAddress = `${input.id}.target`;
  const resources: FeedbackRecord<FeedbackResource>[] = [{address: targetAddress, content: '', metadata: {schema: 'feedback-resource',
    location: {uri: `inspection-target:${encodeURIComponent(input.target)}`}, source: {kind: 'inspection-target', annotation: input.id}}}, {address: `${input.id}.context`, content: '',
    metadata: {schema: 'feedback-resource', location: {uri: `inspection-context:${encodeURIComponent(input.id)}`},
      source: {kind: 'inspection-context', annotation: input.id}}}, ...(input.resources ?? [])];
  return structuredClone(InspectionAnnotationValueSchema.parse({schema: 'inspection-annotation/1', annotation: {
    address: input.id, content: input.opinion?.content ?? '', metadata: {
      schema: 'feedback-annotation', target: {kind: 'resource', ref: targetAddress}, status,
      created_at: new Date(input.createdAt).toISOString(),
      ...(input.opinion === undefined ? {} : {inspectionOpinion: true, severity: input.opinion.severity,
        ...(input.opinion.author === undefined ? {} : {author: input.opinion.author})}),
      resources: resources.map(resource => resource.address),
    },
  }, context: input.context, revision: input.revision, createdAt: input.createdAt,
  ...(Object.keys(details).length ? {resolution: details} : {}), resources, responses: []})) as InspectionAnnotation<C>;
}

export function inspectionOpinion<C>(value: InspectionAnnotation<C>): InspectionOpinion | undefined {
  const {metadata, content} = value.annotation;
  if (metadata.inspectionOpinion !== true) return undefined;
  const severity = metadata.severity;
  if (severity !== 'bug' && severity !== 'suggestion' && severity !== 'question') throw new TypeError('Invalid Inspection opinion severity');
  return {content, severity, ...(metadata.author === undefined ? {} : {author: metadata.author})};
}

/** Issue's binary compatibility state projects all unfinished native statuses to open. */
export function inspectionResolution<C>(value: InspectionAnnotation<C>): {status: 'open' | 'resolved'; resolvedAt?: number; resolvedBy?: string; note?: string} {
  const status = value.annotation.metadata.status === 'resolved' ? 'resolved' : 'open';
  return {status, ...(status === 'resolved' ? resolutionDetails(value.resolution ?? {}) : {})};
}

export const InspectionHandlingRequestSchema = z.strictObject({
  action: z.enum(['report', 'confirm', 'reopen']), expectedRevision: z.number().int().nonnegative(),
  processingBasis: z.boolean().optional(), note: z.string().optional(), author: z.string().optional(),
});
export type InspectionHandlingRequest = z.infer<typeof InspectionHandlingRequestSchema>;
export type InspectionHandlingResult<C> =
  | {status: 'updated' | 'unchanged'; value: InspectionAnnotation<C>}
  | {status: 'not-found'}
  | {status: 'conflict'; message: string};

/** Own immutable capture and assemble handling atomically over shared Annotation behavior. */
export class InspectionAnnotationAggregate<C> {
  readonly #value: InspectionAnnotation<C>;
  constructor(value: InspectionAnnotation<C>) {
    const checked = InspectionAnnotationValueSchema.parse(value) as InspectionAnnotation<C>;
    new FeedbackAnnotationState(checked.annotation, checked.revision);
    this.#value = structuredClone(checked);
  }
  snapshot(): InspectionAnnotation<C> { return structuredClone(this.#value); }
  setResolution(resolution: {status: 'open' | 'resolved'; resolvedAt?: number | undefined; resolvedBy?: string | undefined; note?: string | undefined}, expectedRevision: number): InspectionAnnotation<C> {
    const changed = new FeedbackAnnotationState(this.#value.annotation, this.#value.revision).setStatus({status: resolution.status, expectedRevision});
    if (!changed.ok) throw new Error(changed.error.message);
    return this.#record(changed.value, resolutionDetails(resolution));
  }
  handle(request: InspectionHandlingRequest, at: number): InspectionHandlingResult<C> {
    const input = InspectionHandlingRequestSchema.parse(request);
    const changed = new FeedbackAnnotationState(this.#value.annotation, this.#value.revision).transition({action: input.action, expectedRevision: input.expectedRevision,
      ...(input.processingBasis === undefined ? {} : {processingBasis: input.processingBasis})});
    if (!changed.ok) return {status: 'conflict', message: changed.error.message};
    const value = this.#record(changed.value, {
      ...(changed.value.status === 'resolved' ? {resolvedAt: at} : {}),
      ...(input.author === undefined ? {} : {resolvedBy: input.author}), ...(input.note === undefined ? {} : {note: input.note}),
    });
    return {status: value.revision === this.#value.revision ? 'unchanged' : 'updated', value};
  }
  reply(request: InspectionReplyRequest): InspectionReplyResult<C> {
    const input = InspectionReplyRequestSchema.parse(request), value = this.#value;
    const resources = input.resources ?? [];
    const response: FeedbackRecord<FeedbackResponse> = {address: input.id, content: input.content, metadata: {
      schema: 'feedback-response', reply_to: input.replyTo ?? value.annotation.address, thread: value.annotation.address,
      outputs: [...(input.outputs ?? []), ...resources.map(resource => resource.address)],
      ...(input.author === undefined ? {} : {author: input.author}),
    }};
    const previous = value.responses.find(item => item.address === input.id);
    if (previous) {
      const same = canonicalJson(previous) === canonicalJson(response) && resources.every(resource => value.resources.some(item => canonicalJson(item) === canonicalJson(resource)));
      return same ? {status: 'existing', value: this.snapshot(), response: structuredClone(previous)} : {status: 'conflict', message: 'Reply identity already has different content.'};
    }
    if (input.expectedRevision !== value.revision) return {status: 'conflict', message: 'Annotation revision conflict.'};
    if (value.revision === Number.MAX_SAFE_INTEGER || input.id === value.annotation.address || value.resources.some(item => item.address === input.id)) return {status: 'conflict', message: 'Reply identity or revision is unavailable.'};
    if (response.metadata.reply_to !== value.annotation.address && !value.responses.some(item => item.address === response.metadata.reply_to)) return {status: 'conflict', message: 'Reply parent is outside this Annotation.'};
    const allResources = [...value.resources];
    for (const resource of resources) {
      const existing = allResources.find(item => item.address === resource.address);
      if (resource.address === value.annotation.address || value.responses.some(reply => reply.address === resource.address) || !checkCurrentRecord(resource, logicalFeedbackIdentity).valid || !existing && !('uri' in resource.metadata.location) || existing && canonicalJson(existing) !== canonicalJson(resource)) return {status: 'conflict', message: 'Material must retain its original identity and provide a URI for new bytes.'};
      if (!existing) allResources.push(resource);
    }
    if (!checkCurrentRecord(response, logicalFeedbackIdentity).valid || !response.metadata.outputs?.every(ref => allResources.some(resource => resource.address === ref))) return {status: 'conflict', message: 'Reply requires text or actual retained materials.'};
    const next = InspectionAnnotationValueSchema.parse({...value, revision: value.revision + 1, resources: allResources, responses: [...value.responses, response]}) as InspectionAnnotation<C>;
    return {status: 'created', value: structuredClone(next), response: structuredClone(response)};
  }

  #record(changed: FeedbackAnnotationState, details: {resolvedAt?: number; resolvedBy?: string; note?: string}): InspectionAnnotation<C> {
    const value = this.#value;
    if (changed.revision === value.revision) return this.snapshot();
    const response: FeedbackRecord<FeedbackResponse> = {
      address: `${value.annotation.address}.handling.${changed.revision}`,
      content: details.note ?? '', metadata: {schema: 'feedback-response', reply_to: value.annotation.address,
        thread: value.annotation.address, outputs: value.annotation.metadata.resources ?? [],
        ...(details.resolvedBy === undefined ? {} : {author: details.resolvedBy}),
        handling: {schema: 'inspection-handling/1', statusIntent: changed.status, basis: {revision: value.revision, annotation: value.annotation}},
      },
    };
    return InspectionAnnotationValueSchema.parse({...value, annotation: changed.snapshot(), revision: changed.revision,
      resolution: details, responses: [...value.responses, response]}) as InspectionAnnotation<C>;
  }
}

function resolutionDetails(value: {resolvedAt?: number | undefined; resolvedBy?: string | undefined; note?: string | undefined}) {
  return {...(value.resolvedAt === undefined ? {} : {resolvedAt: value.resolvedAt}),
    ...(value.resolvedBy === undefined ? {} : {resolvedBy: value.resolvedBy}), ...(value.note === undefined ? {} : {note: value.note})};
}

/** Reply identities are caller-selected; a replay observes the original reply before revision checks. */
export const InspectionReplyRequestSchema = z.strictObject({
  id: z.string().min(1).max(256), expectedRevision: z.number().int().nonnegative(),
  replyTo: z.string().min(1).max(256).optional(), content: z.string().max(65536),
  resources: z.array(resourceRecordSchema).max(20).optional(),
  outputs: z.array(z.string().min(1).max(256)).max(32).optional(), author: z.string().optional(),
});
export type InspectionReplyRequest = z.infer<typeof InspectionReplyRequestSchema>;
export type InspectionReplyResult<C> =
  | {status: 'created' | 'existing'; value: InspectionAnnotation<C>; response: FeedbackRecord<FeedbackResponse>}
  | {status: 'not-found'} | {status: 'conflict'; message: string};
