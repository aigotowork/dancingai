/** @aiPurpose Map original Page conversations and preserve native per-item feedback results without owning storage. */
import type {FeedbackClient, FeedbackSubmitInput, FeedbackSubmissionResult, FeedbackRecord, SourceBuild} from '@dancingai/api/feedback';
import {feedbackAttachmentUploadMetadataSchema, feedbackServiceContract} from '@dancingai/api/feedback';
import {feedbackPageAnchorSchema} from '@dancingai/inspection-contracts/context';
import type {CompositionSubmitResult, PromptContent} from '../contracts.js';
import {cloneJson, validateRetention, validatePromptContent, sameJson, getPromptAttachments, getPromptResources, promptComments} from '../model.js';
import {formatFeedbackBody} from '../format.js';
import type {CopyMaterial} from '../handoff.js';
import {attachmentByteLength} from '../../../service-feedback/attachment-bytes.js';
import {snapshotSourceEvidence} from '../../../service-feedback/source-positions.js';

export interface FeedbackServiceAdapterOptions {
  client: Pick<FeedbackClient, 'discovery' | 'submitFeedback' | 'lookupRequest'>;
  serverId: string;
  spaceId: string;
}
export type FeedbackOriginal = FeedbackSubmitInput;
export type FeedbackBatchPreparation = {requestId: string; target?: FeedbackSubmitInput['conversations'][number]['target']; contents: readonly PromptContent[]; attachments?: readonly CopyMaterial[]; sourceBuild?: SourceBuild; sourceDestination?: string | undefined};
export type FeedbackUpload = CopyMaterial & {requestId: string; byteLength: number};
export type FeedbackBatchPlan = {original: FeedbackSubmitInput; uploads: FeedbackUpload[]};
export interface FeedbackServiceAdapter {
  readonly scope: Readonly<Pick<FeedbackRecord, 'serverId' | 'spaceId'>>;
  /** Plan all attachments and validate the byte-free request before any network operation. */
  prepareMany(input: FeedbackBatchPreparation): FeedbackBatchPlan;
  validateOriginal(original: FeedbackOriginal): void;
  validateResult(original: FeedbackOriginal, result: CompositionSubmitResult): void;
  reconcile(previous: CompositionSubmitResult | undefined, next: CompositionSubmitResult): CompositionSubmitResult;
  submit(original: FeedbackSubmitInput): Promise<CompositionSubmitResult>;
  /** Neither missing nor partial outcomes authorize replay. */
  recover(original: FeedbackOriginal, signal?: AbortSignal): Promise<CompositionSubmitResult>;
}
const unknown = (message = '提交结果未确认，请核对原请求。'): Extract<CompositionSubmitResult, {state: 'unknown'}> => ({state: 'unknown', message});

/** @aiPurpose Centralize conversation admission, mapping and recovery. @aiUsage Borrow an authenticated client; the host journals prepared input before submit. */
export class FeedbackConversationAdapter implements FeedbackServiceAdapter {
  readonly scope: Readonly<Pick<FeedbackRecord, 'serverId' | 'spaceId'>>;
  private readonly actorId: string;
  private readonly endpoint: FeedbackClient['discovery']['endpoint'];
  private readonly profile: FeedbackClient['discovery']['profile'];
  constructor(private readonly options: FeedbackServiceAdapterOptions) {
    this.scope = Object.freeze({serverId: options.serverId, spaceId: options.spaceId});
    this.actorId = options.client.discovery.actor.id;
    this.endpoint = options.client.discovery.endpoint;
    this.profile = options.client.discovery.profile;
    this.admitted();
  }
  private admitted() {
    const {client, serverId, spaceId} = this.options;
    if (!serverId || !spaceId || client.discovery.endpoint !== this.endpoint || client.discovery.profile !== this.profile || client.discovery.server.id !== serverId || client.discovery.actor.id !== this.actorId || !client.discovery.spaces.some(space => space.id === spaceId)) throw new Error('反馈服务或空间已改变，请保留原草稿并重新连接。');
  }
  validateOriginal(original: FeedbackOriginal): void {
    if (!original || original.spaceId !== this.scope.spaceId) throw new Error('原请求不属于当前反馈空间。');
    feedbackServiceContract.submitFeedback['~orpc'].inputSchema!.parse(original);
  }
  validateResult(original: FeedbackOriginal, result: CompositionSubmitResult): void {
    if ('receipt' in result && result.receipt) {
      if (!(sameJson(this.project(result.receipt, original), result) || (result.state === 'unknown' && sameJson(receiptOf(this.project(result.receipt, original)), result.receipt)))) throw new Error('原提交收据无效，已保留。');
      return;
    }
    if (result.state !== 'unknown' || typeof result.message !== 'string') throw new Error('会话提交缺少原始收据。');
  }
  prepareMany(input: FeedbackBatchPreparation): FeedbackBatchPlan {
    this.admitted();
    const discovery = this.options.client.discovery;
    const capabilities = discovery.spaces.find(space => space.id === this.scope.spaceId)?.capabilities;
    if (!capabilities?.create || !capabilities.attachmentUpload) throw new Error('当前反馈空间未开放提交和附件上传。');
    // A new feedback destination does not acquire the original project's maps.
    // Keep the capture, but only put build identities in the new request when admitted there.
    const admitsBuild = (build: SourceBuild) =>
      (!discovery.project || build.projectId === discovery.project.id) &&
      (!input.sourceDestination || input.sourceDestination === this.endpoint);
    const sourceBuild = input.sourceBuild && admitsBuild(input.sourceBuild) ? input.sourceBuild : undefined;
    const uploads: FeedbackUpload[] = [];
    const conversations = input.contents.map((content, index) => {
      validatePromptContent(content);
      const comments = promptComments(content);
      // Extra host materials belong to the current editor only.
      const attachments = index === 0 ? input.attachments ?? [] : [];
      if (attachments.length && !content.body.trim() && !content.references.length && !content.images?.length && !content.resources?.length) comments.push({body: '', references: [], nextId: 1});
      return {clientId: `conversation-${index}`, ...(content.title?.trim() ? {title: content.title.trim()} : {}), ...(input.target ? {target: input.target} : {}),
        comments: comments.map((comment, commentIndex) => ({clientId: `comment-${commentIndex}`, ...(sourceBuild ? {sourceBuild} : {}), ...this.comment(comment, commentIndex === comments.length - 1 ? attachments : [], admitsBuild, material => {
          const requestId = `upload-${input.requestId}-${uploads.length}`;
          const byteLength = attachmentByteLength(material.bytesBase64);
          const metadata = feedbackAttachmentUploadMetadataSchema.safeParse({spaceId: this.scope.spaceId, requestId, name: material.name, mediaType: material.mediaType, byteLength});
          if (!metadata.success) throw new Error(`附件 ${material.name} 的文件名或类型不受服务支持；原件保留。`);
          uploads.push({...material, requestId, byteLength});
          return {resourceId: requestId};
        })}))};
    });
    const original = {spaceId: this.scope.spaceId, requestId: input.requestId, conversations};
    this.validateOriginal(original);
    return {original: freezeJson(cloneJson(original)), uploads};
  }
  private comment(content: PromptContent, attachments: readonly CopyMaterial[], admitsBuild: (build: SourceBuild) => boolean, plan: (material: CopyMaterial) => {resourceId: string}) {
    const contextRefs = content.references.flatMap(item => {
      if (item.retention?.state !== 'saved') return [];
      validateRetention(item.retention);
      const source = item.retention.reference.service;
      if (source && (source.serverId !== this.scope.serverId || source.spaceId !== this.scope.spaceId)) throw new Error(`引用 #${item.id} 属于其他服务或空间，不能重定向提交。`);
      const {resourceAddress, summary} = item.retention.reference;
      return [{markerId: item.id, reference: {resourceAddress, summary}}];
    });
    const materials = getPromptAttachments(content);
    if (attachments.length + materials.length > 16) throw new Error('提交附件超过 16 个，请先保留完整 JSON 并减少本次材料。');
    const local = content.references.filter(item => item.retention?.state !== 'saved'), resources = getPromptResources(content);
    const anchors = content.references.flatMap(({context}) => {
      const parsed = feedbackPageAnchorSchema.safeParse(context.feedbackAnchor);
      return parsed.success ? [parsed.data] : [];
    });
    for (const resource of resources) {
      const parsed = feedbackPageAnchorSchema.safeParse(resource.feedbackAnchor);
      if (parsed.success) anchors.push(parsed.data);
    }
    const pageAnchors = [...new Map(anchors.map(anchor => [JSON.stringify([anchor.pageUrl, anchor.domId]), anchor])).values()].slice(0, 200);
    const positions = [...content.references.flatMap(({id, context}) => {
      const evidence = snapshotSourceEvidence(context);
      return evidence ? [{markerId: id, evidence}] : [];
    }), ...resources.flatMap(resource => resource.sourceEvidence ? [{markerId: resource.id, evidence: resource.sourceEvidence}] : [])].slice(0, 16).map(({markerId, evidence}) => {
      if (evidence.kind !== 'generated' || !evidence.build || admitsBuild(evidence.build)) return {markerId, evidence};
      const {build: _, ...coordinates} = evidence;
      return {markerId, evidence: coordinates};
    });
    return {...(pageAnchors.length ? {pageAnchors} : {}), ...(positions.length ? {sourceCapture: {positions}} : {}), body: local.length || resources.length ? formatFeedbackBody(local, content.body, resources) : content.body, contextRefs, ...((attachments.length || materials.length) ? {attachmentRefs: [...attachments, ...materials].map(plan)} : {})};
  }
  private project(value: unknown, original: FeedbackSubmitInput): CompositionSubmitResult {
    const parsed = feedbackServiceContract.submitFeedback['~orpc'].outputSchema!.safeParse(value);
    if (!parsed.success) return unknown();
    const receipt = cloneJson(parsed.data);
    if (receipt.serverId !== this.scope.serverId || receipt.spaceId !== this.scope.spaceId || !sameJson(receipt.originalRequest, original)) return unknown();
    if (receipt.state === 'refused') return {state: 'failed', message: receipt.message, receipt};
    if (receipt.state === 'unknown' || !receipt.result.ok) return {...unknown(), receipt};
    const native = receipt.result.value, steps = native.steps;
    const expected = original.conversations.flatMap((conversation, index) => {
      const conversationId = conversation.clientId ?? String(index);
      return [{kind: 'conversation', id: conversationId}, ...conversation.comments.flatMap((comment, commentIndex) => {
        const id = `${conversationId}/${comment.clientId ?? String(commentIndex)}`;
        return [{kind: 'annotation', id}];
      })];
    });
    const complete = native.state === 'complete' && expected.every(item => steps.filter(step => step.kind === item.kind && step.id === item.id && step.effect === 'saved').length === 1) && steps.every(step => step.effect === 'saved');
    if (complete) return {state: 'saved', ...this.scope, conversationIds: original.conversations.map((item, index) => steps.find(step => step.kind === 'conversation' && step.id === (item.clientId ?? String(index)))!.address), receipt};
    if (native.state === 'partial' || steps.some(step => step.effect === 'saved')) return {state: 'partial', ...this.scope, message: '部分内容已保存；请核对逐项结果，不会重新发送原评论。', receipt};
    if (native.state === 'rejected' && steps.every(step => step.effect === 'none')) return {state: 'failed', message: native.error?.message ?? '原请求被拒绝，未保存。', receipt};
    return {...unknown(), receipt};
  }
  reconcile(previous: CompositionSubmitResult | undefined, next: CompositionSubmitResult): CompositionSubmitResult {
    if (!previous) return next;
    if (previous.state === 'saved' || previous.state === 'failed') return previous;
    const before = receiptOf(previous), after = receiptOf(next);
    if (before && !after) return previous;
    if (before?.state !== 'returned' || !before.result.ok) return next;
    if (after?.state !== 'returned' || !after.result.ok) return previous;
    const saved = before.result.value.steps.filter(step => step.effect === 'saved');
    const steps = after.result.value.steps;
    return saved.every(item => steps.some(step => step.kind === item.kind && step.id === item.id && step.address === item.address && step.effect === 'saved')) ? next : previous;
  }
  async submit(original: FeedbackSubmitInput): Promise<CompositionSubmitResult> {
    try {
      this.admitted(); this.validateOriginal(original);
      const result = await this.options.client.submitFeedback(cloneJson(original));
      const projected = this.project(result, original);
      try {this.admitted(); return projected;} catch {return {...unknown(), ...('receipt' in projected ? {receipt: projected.receipt} : {})};}
    } catch {return unknown();}
  }
  async recover(original: FeedbackOriginal, signal?: AbortSignal): Promise<CompositionSubmitResult> {
    try {
      this.admitted(); this.validateOriginal(original);
      const lookup = await this.options.client.lookupRequest({spaceId: this.scope.spaceId, requestId: original.requestId}, ...(signal ? [{signal}] : []));
      this.admitted();
      if (lookup?.state !== 'found') return unknown();
      return this.project(lookup.result, original);
    } catch {return unknown();}
  }
}
export function createFeedbackServiceAdapter(options: FeedbackServiceAdapterOptions): FeedbackServiceAdapter {return new FeedbackConversationAdapter(options);}
function freezeJson<T>(value: T): T {
  if (value && typeof value === 'object') {for (const child of Object.values(value)) freezeJson(child); Object.freeze(value);}
  return value;
}

function receiptOf(result: CompositionSubmitResult): FeedbackSubmissionResult | undefined {
  const parsed = feedbackServiceContract.submitFeedback['~orpc'].outputSchema!.safeParse('receipt' in result ? result.receipt : undefined);
  return parsed.success ? parsed.data : undefined;
}
