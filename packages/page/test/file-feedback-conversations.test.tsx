/** Frozen local conversations, original-request recovery and visible directory consumer. */
import React, {act} from 'react';
import {createRoot} from 'react-dom/client';
import {beforeEach, expect, it, vi} from 'vitest';
import {localFeedbackConversationIntent} from '@dancingai/api/local-feedback';
import type {LocalFeedbackConversationInput, LocalFeedbackConversationResult} from '@dancingai/api/local-feedback';
import type {PromptContent} from '../src/feedback-ui/context-composer/contracts.js';
import {createPageFileFeedbackController} from '../src/file-feedback/controller.js';
import {FileSubmissionResult} from '../src/file-feedback/view.js';
import {FeedbackPanel} from '../src/context-workspace/feedback-panel.js';
import type {ContextComposer} from '../src/feedback-ui/context-composer/contracts.js';
import type {PageFileFeedbackOptions} from '../src/file-feedback/contracts.js';
import type {PageInspectionController} from '../src/inspection-ui/control/index.js';

beforeEach(() => {Object.assign(globalThis, {IS_REACT_ACT_ENVIRONMENT: true}); sessionStorage.clear(); document.body.innerHTML = '';});
const binding = {directory: '.', writable: true, rootId: 'root', instanceId: 'instance', bindingId: 'binding'};
const plain = (body: string): PromptContent => ({body, references: [], nextId: 1});
async function receipt(input: LocalFeedbackConversationInput, state = 'complete'): Promise<LocalFeedbackConversationResult> {
  const originalRequest = await localFeedbackConversationIntent(input);
  const steps = input.conversations.flatMap(conversation => [
    ...conversation.annotations.flatMap(annotation => [
      ...(annotation.attachments ?? []).flatMap((_, index) => ['bytes', 'resource'].map(kind => ({kind, id: `${conversation.id}/${annotation.id}/attachment/${index}`, address: `${conversation.id}-${annotation.id}-${kind}-${index}.yaml`, effect: 'saved'}))),
      {kind: 'annotation', id: `${conversation.id}/${annotation.id}`, address: `${conversation.id}-${annotation.id}.yaml`, effect: 'saved'},
    ]), {kind: 'conversation', id: conversation.id, address: `${conversation.id}.yaml`, effect: 'saved'},
  ]);
  if (state !== 'complete') steps.at(-1)!.effect = state === 'unknown' ? 'unknown' : 'none';
  return {state: 'returned', scope: structuredClone(binding), originalRequest, result: {ok: true, value: {requestId: input.requestId, address: 'request.yaml', signature: 'sha256:original', state, steps}}} as LocalFeedbackConversationResult;
}
function fixture(run = (input: LocalFeedbackConversationInput) => receipt(input)) {
  let current = true;
  const submitConversations = vi.fn(run), lookupSubmission = vi.fn<() => Promise<LocalFeedbackConversationResult | null>>();
  const prepareSubmission = vi.fn(async () => ({materials: []}));
  const options = {client: {binding, submitConversations, lookupSubmission}, root: {workspace: '/tmp/local-page-conversations', label: 'Local', writable: true}, isCurrent: () => current, subscribe: () => () => {}, prepareSubmission} as unknown as PageFileFeedbackOptions;
  const draft = {getReferenceImageDrafts: () => [], updateAnnotation: vi.fn(), setReferenceImages: vi.fn()} as unknown as PageInspectionController;
  const model = createPageFileFeedbackController(options, document, draft);
  return {model, options, draft, submitConversations, lookupSubmission, prepareSubmission, withdraw() {current = false;}};
}

it('preserves retained comments and marker namespaces, current comment identity and several conversations in one dispatch', async () => {
  const f = fixture();
  const content = {...plain('Current [#1]'), title: 'Theme', commentId: 'working', nextId: 2, resources: [{id: 1, source: 'file' as const, name: 'current.txt', mediaType: 'text/plain', base64: 'Yg==', gaps: ['Original truncation']}], comments: [{id: 'retained', ...plain('First [#1]'), nextId: 2, resources: [{id: 1, source: 'clipboard' as const, name: 'first.txt', mediaType: 'text/plain', base64: 'YQ=='}]}]};
  const result = await f.model.submitCompositions([content, plain('Other topic')]);
  expect(result.state).toBe('saved'); expect(f.submitConversations).toHaveBeenCalledTimes(1);
  const input = f.submitConversations.mock.calls[0]![0];
  expect(input.conversations).toHaveLength(2); expect(input.conversations[0]!.annotations.map(comment => comment.id)).toEqual(['retained', 'working']);
  expect(input.conversations[0]!.annotations[0]!.attachments![0]).toMatchObject({name: '[#1] first.txt', base64: 'YQ=='});
  expect(input.conversations[0]!.annotations[1]!.attachments![0]).toMatchObject({name: '[#1] current.txt', base64: 'Yg=='});
  expect(input.conversations[0]!.annotations[1]!.draft.metadata.localFeedback).toMatchObject({resources: [{gaps: ['Original truncation']}]});
  expect(f.model.getSnapshot().conversationIds).toEqual(['conversation-0.yaml', 'conversation-1.yaml']);
  const restored = f.model.readOriginal(); expect(restored?.contents).toEqual([content, plain('Other topic')]);
  f.model.dispose();
});

it('freezes typed capture and host materials before awaits and records unavailable evidence without retargeting a retained address', async () => {
  const f = fixture(); f.model.dispose();
  const context = {kind: 'component' as const, basis: 'runtime' as const, capturedAt: '2026-01-01T00:00:00.000Z', page: {url: 'https://old.test/route', title: 'Original'}, component: {id: 'c', displayName: 'Widget'}, scope: {sessionId: 'old-session'}, gaps: ['state unavailable']};
  const content = {...plain('Original [#1]'), nextId: 2, references: [{id: 1, context, retention: {state: 'saved' as const, reference: {resourceAddress: 'remote-resource', service: {serverId: 'foreign', spaceId: 'old'}, summary: {label: 'Widget', page: context.page}}, steps: []}}]};
  const material = {name: 'original.log', state: 'available' as const, purpose: 'content' as const, mediaType: 'text/plain', base64: 'YQ=='};
  let release!: (result: unknown) => void;
  const prepareSubmission = vi.fn(() => new Promise(done => {release = done;}));
  const model = createPageFileFeedbackController({...f.options, prepareSubmission} as PageFileFeedbackOptions, document, f.draft);
  const work = model.submitComposition(content);
  content.body = 'Changed'; context.scope.sessionId = 'new-session';
  release({materials: [material, {name: 'capture-gap', state: 'unavailable', reason: 'original evidence gap'}]});
  await work;
  const annotation = f.submitConversations.mock.calls[0]![0].conversations[0]!.annotations[0]!;
  const bundle = JSON.parse(atob(annotation.attachments!.find(item => item.name === 'context-references.json')!.base64));
  expect(bundle).toMatchObject({body: 'Original [#1]', references: [{context: {scope: {sessionId: 'old-session'}, gaps: ['state unavailable']}, retention: {reference: {resourceAddress: 'remote-resource'}}}]});
  expect(annotation.draft.metadata.resources).toBeUndefined(); expect(annotation.attachments).toContainEqual(materialToAttachment(material));
  expect(annotation.draft.metadata.localFeedback).toMatchObject({materials: [{name: 'original.log'}, {name: 'capture-gap', state: 'unavailable', reason: 'original evidence gap'}]});
  expect(prepareSubmission).toHaveBeenCalledTimes(1); model.dispose();
});
function materialToAttachment(item: {name: string; mediaType: string; base64: string}) {return {name: item.name, mediaType: item.mediaType, base64: item.base64};}

it('allows actual attachment-only comments while title-only content and unresolved required preparation never dispatch', async () => {
  const f = fixture();
  await f.model.submitComposition({...plain(''), title: 'Title alone'}); expect(f.submitConversations).not.toHaveBeenCalled();
  f.prepareSubmission.mockRejectedValueOnce(new Error('Required material unresolved'));
  await f.model.submitComposition(plain('Comment')); expect(f.submitConversations).not.toHaveBeenCalled();
  const result = await f.model.submitComposition({...plain(''), nextId: 2, resources: [{id: 1, source: 'file', name: 'actual.txt', mediaType: 'text/plain', base64: 'YQ=='}]});
  expect(result.state).toBe('saved'); expect(f.submitConversations).toHaveBeenCalledTimes(1); f.model.dispose();
});

it('retains partial per-item receipts through remount, blocks replay/discard and only recovers by original lookup', async () => {
  const f = fixture(input => receipt(input, 'partial'));
  const first = await f.model.submitCompositions([plain('One'), plain('Two')]); expect(first.state).toBe('partial');
  const original = f.model.readOriginal()!; f.model.newDraft(); expect(f.model.getSnapshot().phase).toBe('partial');
  await f.model.submitComposition(plain('Changed')); expect(f.submitConversations).toHaveBeenCalledTimes(1); f.model.dispose();
  const key = `dancingai.page-tools.file-attempt:${f.options.root.workspace}/.:${document.location.pathname}`;
  expect(JSON.parse(sessionStorage.getItem(key)!).receipt.scope).not.toHaveProperty('bindingId');
  const remount = createPageFileFeedbackController(f.options, document, f.draft);
  expect(remount.getSnapshot().phase).toBe('partial'); expect(remount.readOriginal()?.contents).toEqual(original.contents);
  f.lookupSubmission.mockResolvedValueOnce(null);
  expect((await remount.recoverComposition()).state).toBe('unknown'); expect(remount.getSnapshot().phase).toBe('partial');
  f.lookupSubmission.mockResolvedValueOnce(await receipt(f.submitConversations.mock.calls[0]![0]));
  expect((await remount.recoverComposition()).state).toBe('saved'); expect(f.submitConversations).toHaveBeenCalledTimes(1);
  expect(f.prepareSubmission).toHaveBeenCalledTimes(1); remount.dispose();
});

it('late completion after cancellation remains unknown and another mounted consumer cannot overwrite the journal', async () => {
  let finish!: (value: LocalFeedbackConversationResult) => void;
  const f = fixture(() => new Promise(done => {finish = done;}));
  const second = createPageFileFeedbackController(f.options, document, f.draft);
  const work = f.model.submitComposition(plain('Original'));
  await vi.waitFor(() => expect(f.submitConversations).toHaveBeenCalledTimes(1));
  await second.submitComposition(plain('Concurrent')); expect(f.submitConversations).toHaveBeenCalledTimes(1);
  f.model.cancel(); finish(await receipt(f.submitConversations.mock.calls[0]![0])); await work;
  expect(f.model.getSnapshot().phase).toBe('unknown'); expect(f.model.readOriginal()?.content.body).toBe('Original');
  second.dispose(); f.model.dispose();
});

it('renders native partial effects with original lookup and prevents starting another draft', async () => {
  const f = fixture(input => receipt(input, 'partial')); await f.model.submitComposition(plain('Original'));
  const element = document.createElement('div'); document.body.append(element); const root = createRoot(element);
  await act(async () => root.render(<FileSubmissionResult controller={f.model} state={f.model.getSnapshot()} draftText="Original" onHistory={() => {}} onNew={() => {}} allowUnknownAcknowledgement={false}/>));
  expect(element.textContent).toContain('部分内容已保存'); expect(element.textContent).toContain('原提交逐项结果'); expect(element.textContent).toContain('conversation-0/comment-0');
  expect(element.textContent).toContain('核对原请求'); expect(element.textContent).not.toContain('再提一条');
  await act(async () => root.unmount()); f.model.dispose();
});

it('actual local FeedbackPanel submits retained and current comments through shared Notes and the native directory client', async () => {
  const f = fixture(), element = document.createElement('div'); document.body.append(element); const root = createRoot(element);
  const composer: {current: ContextComposer | null} = {current: null};
  const snapshot = {annotation: '', task: 'idle'};
  await act(async () => root.render(<FeedbackPanel options={{document, role: 'subject'} as never} controller={f.draft} adapter={{subscribe: () => () => {}, getSnapshot: () => snapshot} as never} fileFeedback={f.model} composer={composer} open={true} saved={null} onMounted={() => {}} onBrowse={() => {}} onClose={() => {}}/>));
  await act(async () => {expect(await composer.current!.ready).toBe(true);});
  const api = composer.current!.api!;
  await act(async () => {
    let before = await api.read({});
    await api.update({requestId: 'panel-first', expected: before.version, title: 'One local topic', body: 'First independent opinion'});
    before = await api.read({});
    expect((await api.comments.commit({requestId: 'panel-commit', expected: before.version})).state).toBe('accepted');
    before = await api.read({});
    await api.update({requestId: 'panel-second', expected: before.version, body: 'Second independent opinion'});
  });
  let result: unknown;
  await act(async () => {const before = await api.read({}); result = await api.submission.submit({requestId: 'panel-submit', expected: before.version});});
  expect(result).toMatchObject({state: 'saved', conversationIds: ['conversation-0.yaml']});
  expect(f.submitConversations).toHaveBeenCalledTimes(1);
  expect(f.submitConversations.mock.calls[0]![0].conversations[0]!.annotations.map(item => item.draft.content)).toEqual(['First independent opinion', 'Second independent opinion']);
  await act(async () => {expect(await composer.current!.showLibrary!()).toBe(true);});
  const history = element.querySelector('[data-harness-ideas]')!.shadowRoot!.querySelector('#ideas-library')!;
  expect(history.textContent).toContain('原提交逐项结果');
  await act(async () => root.unmount()); f.model.dispose();
});

it('legacy unknown Annotation journals keep exact address and original text without native lookup or replay', async () => {
  const f = fixture(); f.model.dispose();
  const key = `dancingai.page-tools.file-attempt:${f.options.root.workspace}/.:${document.location.pathname}`;
  sessionStorage.setItem(key, JSON.stringify({requestId: 'legacy', startedAt: '2020-01-01', state: 'pending', address: 'old.yaml#comments/c100', intent: {requestId: 'legacy', content: 'Old opinion', materials: []}}));
  const model = createPageFileFeedbackController(f.options, document, f.draft);
  expect(model.getSnapshot()).toMatchObject({phase: 'unknown', address: 'old.yaml#comments/c100', originalContent: 'Old opinion'});
  await model.submitComposition(plain('New text')); await model.recoverComposition(); model.newDraft();
  expect(f.submitConversations).not.toHaveBeenCalled(); expect(f.lookupSubmission).not.toHaveBeenCalled();
  expect(JSON.parse(sessionStorage.getItem(key)!)).toMatchObject({requestId: 'legacy', address: 'old.yaml#comments/c100'}); model.dispose();
});

it('incomplete or foreign native receipts cannot claim complete success or clear the original attempt', async () => {
  const f = fixture(async input => {const result = await receipt(input); if (result.state === 'returned' && result.result.ok) result.result.value.steps.pop(); return result;});
  const result = await f.model.submitComposition(plain('One')); expect(result.state).toBe('partial');
  const before = f.model.readOriginal();
  const wrong = await receipt(f.submitConversations.mock.calls[0]![0]); wrong.scope.rootId = 'foreign-root';
  f.lookupSubmission.mockResolvedValueOnce(wrong);
  expect((await f.model.recoverComposition()).state).toBe('unknown'); expect(f.model.getSnapshot().phase).toBe('partial'); expect(f.model.readOriginal()?.contents).toEqual(before?.contents); f.model.dispose();
});
