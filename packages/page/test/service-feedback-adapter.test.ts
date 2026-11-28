/** @aiPurpose Verify conversation projection and retained per-item recovery at the Page service boundary. */
import {expect, it, vi} from 'vitest';
import type {FeedbackClient, FeedbackSubmitInput, FeedbackSubmissionResult} from '@dancingai/api/feedback';
import {FeedbackConversationAdapter} from '../src/feedback-ui/context-composer/service/index.js';
import {savedBatch} from './service-feedback/fixtures.js';
const content = {title: 'Conversation title', body: 'Current', references: [], nextId: 1};
function fixture(projectEndpoint?: string) {
  const send = vi.fn(async (input: FeedbackSubmitInput): Promise<FeedbackSubmissionResult> => savedBatch(input));
  const lookup = vi.fn();
  const client = {discovery: {endpoint: projectEndpoint ?? 'https://feedback.test/', profile: 'feedback-only', server: {id: 'server'}, actor: {id: 'actor'}, ...(projectEndpoint ? {project: {id: 'space'}} : {}), spaces: [{id: 'space', capabilities: {create: true, attachmentUpload: true}}]}, submitFeedback: send, lookupRequest: lookup} as unknown as FeedbackClient;
  return {client, send, lookup, adapter: new FeedbackConversationAdapter({client, serverId: 'server', spaceId: 'space'})};
}
it('keeps source positions on a new project without borrowing a build from another destination', () => {
  const endpoint = 'https://feedback.test/projects/space/';
  const {adapter} = fixture(endpoint);
  const build = {projectId: 'space', buildId: 'build-1'};
  const coordinates = {kind: 'generated' as const, script: 'https://app.test/app.js', line: 1, column: 5};
  const direct = {kind: 'original' as const, basis: 'application' as const, location: {file: 'src/app.tsx', line: 4, column: 0}};
  const evidence = {id: 1, source: 'file' as const, name: 'capture.json', mediaType: 'application/json', base64: 'e30='};
  const prepare = (sourceBuild: typeof build, sourceDestination: string) => {
    const contents = [{...content, nextId: 3, resources: [
      {...evidence, sourceEvidence: {...coordinates, build: sourceBuild}},
      {...evidence, id: 2, sourceEvidence: direct},
    ]}];
    const {original} = adapter.prepareMany({requestId: 'source-scope', sourceBuild, sourceDestination, contents});
    expect(contents[0]!.resources[0]!.sourceEvidence).toEqual({...coordinates, build: sourceBuild});
    return original.conversations[0]!.comments[0]!;
  };
  expect(prepare(build, endpoint)).toMatchObject({sourceBuild: build, sourceCapture: {positions: [{markerId: 1, evidence: {...coordinates, build}}, {markerId: 2, evidence: direct}]}});
  for (const [foreignBuild, foreignEndpoint] of [
    [{...build, projectId: 'other'}, 'https://feedback.test/projects/other/'],
    [build, 'https://other.test/projects/space/'],
  ] as const) {
    const comment = prepare(foreignBuild, foreignEndpoint);
    expect(comment).not.toHaveProperty('sourceBuild');
    expect(comment.sourceCapture?.positions).toEqual([{markerId: 1, evidence: coordinates}, {markerId: 2, evidence: direct}]);
  }
});
it('maps retained and current comments into one conversation with independent markers and material bytes', () => {
  const {adapter, send} = fixture();
  const resource = {id: 1, source: 'file' as const, name: 'original.txt', mediaType: 'text/plain', base64: 'YQ=='};
  const {original, uploads} = adapter.prepareMany({requestId: 'batch', contents: [{...content, comments: [{id: 'retained', body: 'First [#1]', references: [], resources: [resource], nextId: 2}], body: '', resources: [resource], nextId: 2}, {...content, title: 'Second'}]});
  expect(original.conversations).toHaveLength(2);
  expect(original.conversations[0]!.title).toBe(content.title);
  expect(original.conversations[0]!.comments).toHaveLength(2);
  expect(uploads).toMatchObject([0, 1].map(index => ({requestId: `upload-batch-${index}`, name: '[#1] original.txt', mediaType: 'text/plain', bytesBase64: 'YQ=='})));
  for (const [index, comment] of original.conversations[0]!.comments.entries()) {
    expect(comment.attachmentRefs).toEqual([{resourceId: uploads[index]!.requestId}]);
    expect(comment).not.toHaveProperty('attachments');
    expect(comment).not.toHaveProperty('title');
  }
  expect(original.conversations[0]!.comments[1]!.body).toContain('File: original.txt');
  expect(Object.isFrozen(original.conversations[0]!.comments[0]!.attachmentRefs)).toBe(true);
  expect(send).not.toHaveBeenCalled();
});
it('always uses one native batch for a single comment; attachment-only is admitted but title-only is unsent', async () => {
  const {adapter, send} = fixture();
  expect(() => adapter.prepareMany({requestId: 'empty', contents: [{...content, body: ''}]})).toThrow();
  const {original} = adapter.prepareMany({requestId: 'attachment', contents: [{...content, body: ''}], attachments: [{name: 'screen.png', mediaType: 'image/png', bytesBase64: 'YQ=='}]});
  expect(original.conversations[0]!.comments[0]!.body).toBe('');
  const result = await adapter.submit(original);
  expect(result).toMatchObject({state: 'saved', conversationIds: ['conversation/1'], receipt: savedBatch(original)});
  expect(send).toHaveBeenCalledTimes(1);
});
it('complete requires every expected comment, conversation membership step to be saved', async () => {
  const {adapter, send} = fixture();
  const {original} = adapter.prepareMany({requestId: 'incomplete', contents: [content], attachments: [{name: 'a.txt', mediaType: 'text/plain', bytesBase64: 'YQ=='}]});
  for (const omit of ['conversation', 'annotation']) {
    const receipt = savedBatch(original);
    if (receipt.state !== 'returned' || !receipt.result.ok) throw Error('fixture');
    receipt.result.value.steps = receipt.result.value.steps.filter(step => step.kind !== omit);
    send.mockResolvedValueOnce(receipt);
    expect(await adapter.submit(original)).toMatchObject({state: 'partial', receipt});
  }
});
it('keeps a full saved/none/unknown partial receipt and recovers by original batch lookup without sending', async () => {
  const {adapter, send, lookup} = fixture();
  const {original} = adapter.prepareMany({requestId: 'partial', contents: [{...content, comments: [{id: 'earlier', body: 'Earlier', references: [], nextId: 1}]}]});
  const receipt = savedBatch(original);
  if (receipt.state !== 'returned' || !receipt.result.ok) throw Error('fixture');
  receipt.result.value.state = 'partial';
  receipt.result.value.steps[1]!.effect = 'unknown';
  receipt.result.value.steps[2]!.effect = 'none';
  send.mockResolvedValueOnce(receipt);
  expect(await adapter.submit(original)).toMatchObject({state: 'partial', receipt});
  lookup.mockResolvedValueOnce({state: 'found', result: receipt});
  expect(await adapter.recover(original)).toMatchObject({state: 'partial', receipt});
  expect(lookup).toHaveBeenCalledWith({spaceId: 'space', requestId: original.requestId});
  expect(send).toHaveBeenCalledTimes(1);
});
it('accepts no-effect refusal only for exact original, and fences wrong service or input', async () => {
  const {adapter, send} = fixture();
  const {original} = adapter.prepareMany({requestId: 'exact', contents: [content]});
  const receipt: FeedbackSubmissionResult = {state: 'refused', effect: 'none', message: 'Denied', serverId: 'server', spaceId: 'space', originalRequest: original};
  send.mockResolvedValueOnce(receipt);
  expect(await adapter.submit(original)).toMatchObject({state: 'failed', receipt});
  for (const invalid of [{...receipt, serverId: 'other'}, {...receipt, originalRequest: {...original, requestId: 'other'}}]) {
    send.mockResolvedValueOnce(invalid);
    expect((await adapter.submit(original)).state).toBe('unknown');
  }
});
it('keeps native failure unknown without inventing a no-effect guarantee', async () => {
  const {adapter, send} = fixture();
  const {original} = adapter.prepareMany({requestId: 'native-error', contents: [content]});
  const receipt: FeedbackSubmissionResult = {state: 'returned', serverId: 'server', spaceId: 'space', originalRequest: original, result: {ok: false, error: {code: 'already_exists', message: 'Existing original request'}}};
  send.mockResolvedValueOnce(receipt);
  expect(await adapter.submit(original)).toMatchObject({state: 'unknown', receipt});
});
it('accepts fresher partial receipts while preserving already saved addresses through unknown lookups', async () => {
  const {adapter} = fixture();
  const {original} = adapter.prepareMany({requestId: 'reconcile', contents: [content]});
  const initial = savedBatch(original);
  if (initial.state !== 'returned' || !initial.result.ok) throw Error('fixture');
  initial.result.value.state = 'partial';
  initial.result.value.steps[1]!.effect = 'unknown';
  const previous = {state: 'partial' as const, serverId: 'server', spaceId: 'space', message: 'Partial', receipt: initial};
  expect(adapter.reconcile(previous, {state: 'unknown', message: 'Offline'})).toBe(previous);
  const unknownOriginal = {...previous, state: 'unknown' as const};
  expect(adapter.reconcile(unknownOriginal, {state: 'unknown', message: 'Not found'})).toBe(unknownOriginal);
  const next = structuredClone(previous);
  if (next.receipt.state !== 'returned' || !next.receipt.result.ok) throw Error('fixture');
  next.receipt.result.value.steps[1]!.effect = 'none';
  expect(adapter.reconcile(previous, next)).toBe(next);
  next.receipt.result.value.steps[0]!.address = 'replacement';
  expect(adapter.reconcile(previous, next)).toBe(previous);
});
