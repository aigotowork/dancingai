import {createMaterialPublisher} from './materials.js';
import {createMessageHistory} from './history.js';
/** @aiPurpose Compose service-backed feedback and provide a complete, byte-free handoff for saved records. */
import { useEffect, useRef, useState, useSyncExternalStore, type MutableRefObject } from 'react';
import {createPortal} from 'react-dom';
import {copyText} from '../feedback-ui/copy-text.js';
import { Button, Disclosure, Select, Textarea } from '@dancingai/ui';
import type { IdeaPersistence } from '../feedback-ui/ideas/index.js';
import type { CompositionSubmitResult, ContextComposer, ContextComposerOptions, ContextComposerPersistence, PromptContent } from '../feedback-ui/context-composer/index.js';
import type { ReferenceImageDraft } from '@dancingai/inspection-contracts/protocol';
import type { PageV2RootOptions } from '../v2/contracts.js';
import { ContextComposerPanel } from '../context-workspace/composer.js';
import { createContextPersistence, createPageIdeaPersistence, feedbackDraftKey } from '../context-workspace/persistence.js';
import { createServiceSubmission, type ServiceAttempt, type ServiceAttemptMemory } from './controller.js';
import type { PageServiceFeedbackOptions } from './contracts.js';

export interface SavedFeedbackResource {
  readonly ref: string;
  readonly resourceId?: string;
  readonly name?: string;
  readonly mediaType?: string;
}

/** Format the stable service/UI addresses needed to continue reading a saved feedback record. */
export function formatSavedFeedbackHandoff(input: {uiUrl: string; apiBase: string; spaceId: string; feedbackId: string; sourceUrl?: string; resources?: readonly SavedFeedbackResource[]}): string {
  const apiBase = input.apiBase.replace(/\/+$/, '');
  const query = (path: string, values: Record<string, string>) => `${apiBase}/api/v1/feedback-service/${path}?${new URLSearchParams(values)}`;
  const read = query('feedback', {spaceId: input.spaceId, feedbackId: input.feedbackId});
  const resources = query('resources', {spaceId: input.spaceId, feedbackId: input.feedbackId});
  const lines = [
    'New feedback',
    'Read the feedback and its attachments at the addresses below, then use the original page to investigate the issue.',
    '',
    `Original page: ${input.sourceUrl ?? 'not recorded'}`,
    `Feedback details (GET): ${read}`,
    `Feedback page: ${input.uiUrl}`,
  ];
  if (input.resources?.length) {
    lines.push('', 'Attachments and materials (GET):');
    for (const resource of input.resources) {
      const label = resource.name ?? resource.ref;
      if (resource.resourceId) lines.push(`${label}: ${query('attachments', {spaceId: input.spaceId, feedbackId: input.feedbackId, resourceId: resource.resourceId})}`);
      else lines.push(`${label}: read URL not provided`);
    }
  }
  lines.push('', `Material list (GET): ${resources}`);
  return lines.join('\n');
}

export function createServiceDrafts() { return { switchBlocked: false, ideas: new Map<string, IdeaPersistence>(), drafts: new Map<string, ContextComposerPersistence>(), attachments: new Map<string, readonly ReferenceImageDraft[]>(), attempts: new Map() as ServiceAttemptMemory }; }
type Props = {
  presentation?: "standard" | "inline";
  memory?: ReturnType<typeof createServiceDrafts>;
  options: PageV2RootOptions;
  service: PageServiceFeedbackOptions;
  composer: MutableRefObject<ContextComposer | null>;
  open: boolean;
  quickActions?: ContextComposerOptions['quickActions'];
  onFeedbackSpace?(id: string): void;
  onMounted(composer: ContextComposer | null): void;
  onBrowse(): void;
  onClose(): void;
};
export function ConnectedFeedbackComposer(props: Props) {
  const [footer] = useState(() => props.options.document.createElement('div'));
  const { service, composer } = props; const discovery = service.client.discovery; const spaces = discovery.spaces; const [spaceId, setSpaceId] = useState(spaces.length === 1 ? spaces[0]!.id : ''), [switching, setSwitching] = useState(false), [message, setMessage] = useState(''); const [choice, setChoice] = useState(spaceId);
  useEffect(() => {props.onFeedbackSpace?.(spaceId);}, [props.onFeedbackSpace, spaceId]);
  const [memory] = useState(() => props.memory ?? createServiceDrafts());
  const { drafts, ideas, attachments, attempts } = memory; const draftKey = spaceId ? feedbackDraftKey({ serverId: discovery.server.id, spaceId, actorId: discovery.actor.id, endpoint: discovery.endpoint }) : 'harness:inspection-page:feedback-unscoped:1';
  if (!drafts.has(draftKey)) drafts.set(draftKey, createContextPersistence(props.options.document, props.options.role !== 'subject', draftKey));
  if (!ideas.has(draftKey)) ideas.set(draftKey, createPageIdeaPersistence(props.options.document, props.options.role !== 'subject', draftKey));
  async function switchSpace() {
    if (memory.switchBlocked) { setMessage('原提交尚未完成，请稍后切换。'); return; }
    if ((choice && !spaces.some((space) => space.id === choice)) || !service.isCurrent()) return;
    setSwitching(true);
    try {
      if (composer.current && !(await composer.current.flush())) { setMessage('草稿尚未安全保存，请核对后再切换空间。'); return; }
      // Start/load the destination draft; never copy the previous body implicitly.
      setSpaceId(choice);
      setMessage('');
    } finally { setSwitching(false); }
  }
  return (
    <>
      {createPortal(<>
      {spaces.length > 1 && (
        <div aria-label="反馈空间选择">
          <Select aria-label="反馈空间" value={choice} disabled={switching} onChange={(event) => setChoice(event.target.value)}><option value="">未绑定的本地草稿</option>{spaces.map((space) => <option key={space.id} value={space.id}>{space.name}</option>)}</Select>
          <Button disabled={switching || choice === spaceId} onClick={() => void switchSpace()}>打开空间草稿</Button>
        </div>
      )}
      {message && <p role="status">{message}</p>}
      </>, footer)}
      <div className="dv-feedback-service-editor" inert={switching}>
        {spaceId ? <DestinationEditor key={feedbackDraftKey({ serverId: discovery.server.id, spaceId, actorId: discovery.actor.id, endpoint: discovery.endpoint })} {...props} footer={footer} spaceId={spaceId} ideas={ideas.get(draftKey)!} persistence={drafts.get(draftKey)!} attachments={attachments} attempts={attempts} memory={memory} /> :
        (
          <ContextComposerPanel
            document={props.options.document}
            subject={props.options.role === 'subject'}
            active={props.open}
            footer={footer}
            presentation={props.presentation ?? "standard"}
            composer={composer}
            persistenceKey={draftKey}
            ideas={ideas.get(draftKey)!}
            persistence={drafts.get(draftKey)!}
            {...(props.quickActions ? { quickActions: props.quickActions } : {})}
            onMounted={props.onMounted}
            onBrowse={props.onBrowse}
            onClose={props.onClose}
          />
        )}
      </div>
    </>
  );
}
function DestinationEditor({
  options,
  service,
  composer,
  open,
  presentation,
  quickActions,
  onMounted,
  onBrowse,
  onClose,
  spaceId,
  persistence,
  ideas,
  attachments,
  attempts,
  memory,
  footer,
}: Props & { footer: HTMLElement; spaceId: string; ideas: IdeaPersistence; persistence: ContextComposerPersistence; attachments: Map<string, readonly ReferenceImageDraft[]>; attempts: ServiceAttemptMemory }) {
  const discovery = service.client.discovery;
  const [publishMaterials]=useState(()=>createMaterialPublisher(options.document,()=>service.isCurrent()?service.client:undefined,()=>spaceId));
  const [submission] = useState(() => createServiceSubmission(service, options.document, spaceId, options.role !== 'subject', attempts));
  const [history] = useState(() => ({...createMessageHistory(service.client, spaceId, service.isCurrent, service.managementUrl ? new URL(service.managementUrl, options.document.URL).href : undefined), parked: submission.parked}));
  useEffect(() => () => submission.dispose(), [submission]);
  useSyncExternalStore(submission.subscribe, submission.getSnapshot);
  const state = submission.state(); const [images, setImages] = useState<readonly ReferenceImageDraft[]>(attachments.get(feedbackDraftKey(submission.scope)) ?? []);
  const [notice, setNotice] = useState('');
  const [showReceipt, setShowReceipt] = useState(false);
  const previousResult = useRef(state.attempt?.result);
  useEffect(() => {
    if (state.attempt?.result === previousResult.current) return;
    previousResult.current = state.attempt?.result;
    if (state.attempt?.result?.state !== 'saved') {setShowReceipt(false); return;}
    setShowReceipt(true);
    const timer = setTimeout(() => setShowReceipt(false), 6000);
    return () => clearTimeout(timer);
  }, [state.attempt?.result]);
  useEffect(() => {if (!notice) return; const timer = setTimeout(() => setNotice(''), 3000); return () => clearTimeout(timer);}, [notice]);
  if (memory) memory.switchBlocked = state.pending;
  useEffect(() => () => { if (memory) memory.switchBlocked = false; }, [memory]);
  const result = state.attempt?.result; const persistenceKey = feedbackDraftKey(submission.scope);
  async function submitContents(contents: PromptContent[]): Promise<CompositionSubmitResult> {
    const sentImages = images;
    const reply = await submission.submitMany(contents, sentImages);
    if (reply.state === 'saved') {
      if (attachments.get(feedbackDraftKey(submission.scope)) === sentImages) attachments.set(feedbackDraftKey(submission.scope), []);
      setImages(current => current === sentImages ? [] : current);
    }
    return reply;
  }
  return (
    <>
      <ContextComposerPanel
        document={options.document}
        subject={options.role === 'subject'}
        active={open}
        presentation={presentation ?? "standard"}
        composer={composer}
        persistenceKey={persistenceKey}
        footer={footer}
        ideas={ideas}
        publishMaterials={publishMaterials}
        {...(options.role !== 'subject' ? {localReferences: () => service.isCurrent() ? () => service.isCurrent() && !submission.state().blocked : undefined} : {})}
        persistence={persistence}
        canSwitch={() => { const current = submission.state(); return !current.pending && !current.blocked && (!current.attempt || (!!current.attempt.result && (current.attempt.result.state === 'saved' || current.attempt.result.state === 'failed'))); }}
        {...(options.contextRetention ? { retain: options.contextRetention } : {})}
        onMounted={onMounted}
        onBrowse={onBrowse}
        onClose={onClose}
        {...(quickActions ? { quickActions } : {})}
        {...{ submission: { history, async park() {
          if (!await submission.park()) return false;
          attachments.delete(persistenceKey);
          setImages([]);
          return true;
        }, subscribe: submission.subscribe, readOriginal() {const attempt = submission.state().attempt; return attempt ? structuredClone({content: attempt.content, ...(attempt.contents ? {contents: attempt.contents} : {}), ...(attempt.result ? {result: attempt.result} : {})}) : undefined;}, original: state.attempt ? {content: state.attempt.content, contents: state.attempt.contents, ...(state.attempt.result ? {result: state.attempt.result} : {})} : undefined, recover: (content) => submission.recover(content), submit: (content) => submitContents([content]), submitMany: submitContents } }}
      />
      {createPortal(<>
      {images.length > 0 && <ul aria-label="原稿图片">{images.map((image) => <li key={image.id}>{image.name}</li>)}</ul>}
      {state.blocked && <p role="alert">原提交记录无法读取或保存；原数据保留，未发送新请求。</p>}
      {!state.current && <p role="status">反馈服务连接已失效；草稿和原请求保留。</p>}
      {state.attempt && (result?.state !== 'saved' || showReceipt) && (
        <div aria-label="反馈提交状态">
          {(result?.state === 'failed' || result?.state === 'partial') && <p role="status">{result.message}</p>}
          {result && 'receipt' in result && result.receipt && <ConversationReceipt result={result} service={service} document={options.document} sourceUrl={sourcePage(state.attempt)} onNotice={setNotice} />}
          {(!result || result.state === 'unknown' || result.state === 'partial') && <Button disabled={state.pending || !state.current} onClick={async () => { const recovered = await composer.current?.recoverSubmission(); if (!recovered) await submission.recover(); }}>{state.attempt.uploads ? '核对附件上传' : '核对原请求结果'}</Button>}
          {result?.state !== 'saved' && <Disclosure variant="plain" summary="原请求详情"><p>{submission.scope.serverId} · {spaceId} · {state.attempt.original.requestId}</p>{state.attempt.uploads?.map(upload => <p key={upload.requestId}>{upload.name} · {upload.requestId}</p>)}<Textarea readOnly aria-label="原提交正文" value={state.attempt.original.conversations.map(item => item.comments.map(comment => comment.body).join('\n\n')).join('\n\n')} /></Disclosure>}
        </div>
      )}
      {notice && <p role="status">{notice}</p>}
      </>, footer)}
    </>
  );
}

function sourcePage(attempt: ServiceAttempt | undefined): string | undefined {
  if (!attempt) return;
  const target = attempt.original.conversations[0]?.target;
  return target?.kind === 'url' ? target.ref : undefined;
}

/** One visible view of the original native receipt; object addresses retain their domain meaning. */
function ConversationReceipt({result, service, document, sourceUrl, onNotice}: {result: CompositionSubmitResult; service: PageServiceFeedbackOptions; document: Document; sourceUrl?: string; onNotice(message: string): void}) {
  const receipt = 'receipt' in result ? result.receipt : undefined;
  if (!receipt || !('serverId' in receipt)) return null;
  const {serverId, spaceId} = receipt;
  const steps = receipt.state === 'returned' && receipt.result.ok ? receipt.result.value.steps : [];
  const labels = {saved: '已保存', none: '未保存', unknown: '待核对'};
  async function copyConversation(conversationId: string, anchor: HTMLElement) {
    if (!service.managementUrl || !service.client.discovery.endpoint) {onNotice('反馈管理入口不可用。'); return;}
    const reference = new URL(service.managementUrl, document.URL);
    reference.hash = '/feedback?' + new URLSearchParams({space: spaceId, conversation: conversationId});
    const read = service.client.discovery.endpoint.replace(/\/+$/, '') + '/api/v1/feedback-service/conversation';
    try {
      await copyText(document, ['New feedback', `Original page: ${sourceUrl ?? 'not recorded'}`, `Feedback page: ${reference.href}`, `Read conversation (POST): ${read}`, JSON.stringify({spaceId: spaceId, conversationId})].join('\n'), anchor);
      onNotice('会话读取信息已复制');
    } catch {onNotice('复制失败，请重试。');}
  }
  async function copyFeedback(feedbackId: string, anchor: HTMLElement) {
    const endpoint = service.client.discovery.endpoint;
    if (!service.managementUrl || !endpoint) {onNotice('反馈管理入口不可用。'); return;}
    const reference = new URL(service.managementUrl, document.URL);
    reference.hash = '/feedback?' + new URLSearchParams({space: spaceId, feedback: feedbackId});
    try {
      const resources = await service.client.readResources({spaceId, feedbackId}).catch(() => undefined);
      await copyText(document, formatSavedFeedbackHandoff({uiUrl: reference.href, apiBase: endpoint, spaceId, feedbackId, sourceUrl, resources: resources?.items}), anchor);
      onNotice('反馈读取信息已复制');
    } catch {onNotice('复制失败，请重试。');}
  }
  return <Disclosure variant="plain" summary="逐项提交结果">
    <ul aria-label="原提交逐项结果">{steps.map((step, index) => <li key={`${step.kind}:${step.id}:${index}`}>
      <span>{step.id} · {step.kind} · {labels[step.effect]} · {step.address}</span>
      {step.error && <span> · {step.error.message}</span>}
      {step.kind === 'conversation' && step.effect === 'saved' && <>
        {service.onOpenConversation && <Button variant="quiet" onClick={() => service.onOpenConversation!({serverId, spaceId, conversationId: step.address})}>打开会话</Button>}
        <Button variant="quiet" onClick={event => void copyConversation(step.address, event.currentTarget)}>复制会话引用</Button>
      </>}
      {step.kind === 'annotation' && step.effect === 'saved' && <>
        {service.onOpenFeedback && <Button variant="quiet" onClick={() => service.onOpenFeedback!({serverId, spaceId, feedbackId: step.address})}>打开反馈</Button>}
        <Button variant="quiet" onClick={event => void copyFeedback(step.address, event.currentTarget)}>复制反馈引用</Button>
      </>}
    </li>)}</ul>
    <Textarea readOnly aria-label="原提交完整收据" value={JSON.stringify(receipt, null, 2)} />
  </Disclosure>;
}
