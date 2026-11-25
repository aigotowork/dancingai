// @vitest-environment jsdom
import {expect, it, vi} from 'vitest';
import {createHash} from 'node:crypto';
import type {FeedbackAttachmentUploadInput, FeedbackAttachmentUploadResult, FeedbackClient, FeedbackSubmitInput} from '@dancingai/api/feedback';
import {createServiceSubmission, type ServiceAttemptMemory} from '../src/service-feedback/controller.js';
import {formatSavedFeedbackHandoff} from '../src/service-feedback/composer.js';
import {savedBatch} from './service-feedback/fixtures.js';

const body = {body: 'original', references: [], nextId: 1};
const evidence = {...body, resources: [{id: 1, source: 'file' as const, name: 'evidence.bin', mediaType: 'application/octet-stream', base64: 'AP8='}], nextId: 2};
function fixture(endpoint = 'https://feedback.test/team/', allowed = true, memory: ServiceAttemptMemory = new Map()) {
  let current = true;
  const discovery = {protocol: 'feedback-service/v5', endpoint, profile: 'feedback-only', server: {id: 'server'}, actor: {id: 'actor'},
    spaces: [{id: 'space', capabilities: {create: true, attachmentUpload: allowed}}]};
  const upload = vi.fn(async (input: FeedbackAttachmentUploadInput): Promise<FeedbackAttachmentUploadResult> =>
    ({state: 'saved', serverId: 'server', spaceId: input.spaceId, requestId: input.requestId, attachment: {
      resourceId: 'objects/' + input.requestId, name: input.name, mediaType: input.mediaType,
      byteLength: (input.bytes as Uint8Array).length, sha256: createHash('sha256').update(input.bytes as Uint8Array).digest('hex'), readUrl: endpoint + 'material'}}));
  const lookupUpload = vi.fn();
  const send = vi.fn(async (input: FeedbackSubmitInput) => savedBatch(input));
  const lookup = vi.fn(async () => ({state: 'not-found' as const}));
  const client = {discovery, submitFeedback: send, lookupRequest: lookup, uploadAttachment: upload, lookupAttachmentUpload: lookupUpload} as unknown as FeedbackClient;
  const mount = () => createServiceSubmission({client, isCurrent: () => current, subscribe: () => () => {}}, document, 'space', false, memory);
  return {mount, upload, lookupUpload, send, lookup, memory, revoke: () => {current = false;}};
}
it('sends original bytes once only on submit, commits the reference request before dispatch, and suppresses an unchanged duplicate', async () => {
  const f = fixture(), controller = f.mount();
  await controller.ready;
  expect(f.upload).not.toHaveBeenCalled();
  f.send.mockImplementation(async (input) => {
    expect(controller.state().attempt?.original).toEqual(input);
    expect(controller.state().attempt?.uploads).toBeUndefined();
    return savedBatch(input);
  });
  expect((await controller.submit(evidence)).state).toBe('saved');
  expect(f.upload.mock.calls[0]![0].bytes).toEqual(new Uint8Array([0, 255]));
  const uploadId = f.upload.mock.calls[0]![0].requestId, original = f.send.mock.calls[0]![0];
  expect(original.requestId).not.toBe(uploadId);
  expect(original.conversations[0]!.comments[0]).toMatchObject({attachmentRefs: [{resourceId: 'objects/' + uploadId}]});
  expect(JSON.stringify(original)).not.toMatch(/bytesBase64|"attachments"|AP8=/);
  expect((await controller.submit(evidence)).state).toBe('saved');
  expect(f.send).toHaveBeenCalledTimes(1);
  expect(f.upload).toHaveBeenCalledTimes(1);
  controller.dispose();
});
it('recovers lost upload acknowledgement using its own identity and requires a fresh explicit action to send Feedback', async () => {
  const f = fixture(), first = f.mount();
  let receipt!: FeedbackAttachmentUploadResult;
  f.upload.mockImplementationOnce(async input => {
    receipt = {state: 'saved', serverId: 'server', spaceId: 'space', requestId: input.requestId, attachment: {
      resourceId: 'durable/object', name: input.name, mediaType: input.mediaType, byteLength: 2, sha256: createHash('sha256').update(input.bytes as Uint8Array).digest('hex'), readUrl: 'https://feedback.test/object'}};
    throw new Error('Upload response lost');
  });
  expect((await first.submit(evidence)).state).toBe('unknown');
  first.dispose();
  const reopened = f.mount();
  await reopened.ready;
  expect(reopened.state().attempt?.content).toEqual(evidence);
  expect((await reopened.submit(evidence)).state).toBe('unknown');
  expect(f.lookupUpload).not.toHaveBeenCalled();
  f.lookupUpload.mockResolvedValueOnce({state: 'found', result: {...receipt, serverId: 'other'}});
  expect((await reopened.recover()).state).toBe('unknown');
  f.lookupUpload.mockResolvedValueOnce({state: 'found', result: receipt});
  expect(await reopened.recover()).toMatchObject({state: 'failed', message: expect.stringContaining('再次点击提交')});
  expect(f.lookupUpload).toHaveBeenLastCalledWith({spaceId: 'space', requestId: receipt.requestId});
  expect(f.send).not.toHaveBeenCalled(); expect(f.lookup).not.toHaveBeenCalled();
  expect((await reopened.submit(evidence)).state).toBe('saved');
  expect(f.upload).toHaveBeenCalledTimes(1);
  expect(f.send.mock.calls[0]![0].conversations[0]!.comments[0]!.attachmentRefs).toEqual([{resourceId: 'durable/object'}]);
  reopened.dispose();
});
it('after a missing upload receipt, a new explicit attempt gets new identities without replaying the uncertain upload', async () => {
  const f = fixture(), controller = f.mount();
  f.upload.mockRejectedValueOnce(Error('lost'));
  expect((await controller.submit(evidence)).state).toBe('unknown');
  f.lookupUpload.mockResolvedValueOnce({state: 'not-found'});
  expect((await controller.recover()).state).toBe('failed');
  expect(f.upload).toHaveBeenCalledTimes(1); expect(f.send).not.toHaveBeenCalled();
  expect((await controller.submit(evidence)).state).toBe('saved');
  expect(f.upload.mock.calls[1]![0].requestId).not.toBe(f.upload.mock.calls[0]![0].requestId);
  controller.dispose();
});
it('fences competing controllers and recovers only the exact byte-free original after Feedback dispatch', async () => {
  const f = fixture(), original = f.mount(), other = f.mount();
  let started!: () => void, finish!: (result: ReturnType<typeof savedBatch>) => void;
  const dispatched = new Promise<void>(resolve => {started = resolve;});
  f.send.mockImplementationOnce(() => new Promise(resolve => {finish = resolve; started();}));
  const pending = original.submit(evidence);
  await dispatched;
  expect((await other.submit({...body, body: 'different'})).state).toBe('unknown');
  const input = f.send.mock.calls[0]![0];
  original.dispose(); finish(savedBatch(input));
  expect((await pending).state).toBe('unknown');
  expect((await other.recover()).state).toBe('unknown');
  expect(f.lookup).toHaveBeenCalledWith({spaceId: 'space', requestId: input.requestId});
  expect(f.lookupUpload).not.toHaveBeenCalled();
  expect(f.send).toHaveBeenCalledTimes(1); expect(f.upload).toHaveBeenCalledTimes(1);
  other.dispose();
});
it('admission loss stops the next effect and keeps an exact upload to check, isolated by endpoint', async () => {
  const f = fixture(), first = f.mount();
  f.upload.mockImplementationOnce(async input => {f.revoke(); return {state: 'unknown', serverId: 'server', spaceId: 'space', requestId: input.requestId};});
  expect((await first.submit(evidence)).state).toBe('unknown');
  expect(first.state().attempt?.uploads?.[0]?.state).toBe('unknown');
  expect(f.send).not.toHaveBeenCalled();
  const g = fixture('https://feedback.test/other/', true, f.memory), next = g.mount();
  await next.ready;
  expect(next.state().attempt).toBeUndefined();
  first.dispose(); next.dispose();
});
it('never sends inline or creates a journal entry without upload admission', async () => {
  const f = fixture(undefined, false), controller = f.mount();
  expect((await controller.submit(evidence)).state).toBe('failed');
  expect(f.upload).not.toHaveBeenCalled(); expect(f.send).not.toHaveBeenCalled();
  expect(controller.state().attempt).toBeUndefined();
  controller.dispose();
});
it('formats saved handoff with original page and resource addresses and no binary payload', () => {
  const value = formatSavedFeedbackHandoff({uiUrl: 'https://feedback.test/ui/#/feedback?space=space&feedback=f-1',
    apiBase: 'https://feedback.test/team/', spaceId: 'space', feedbackId: 'f-1', sourceUrl: 'https://example.test/original?page=2',
    resources: [{ref: 'attachments/f-1/image', resourceId: 'image', name: 'screen.png', mediaType: 'image/png'}]});
  expect(value).toContain('Original page: https://example.test/original?page=2');
  expect(value).toContain('https://feedback.test/team/api/v1/feedback-service/attachments?spaceId=space&feedbackId=f-1&resourceId=image');
  expect(value).not.toContain('base64');
});

it('preflights every attachment before dispatching the first byte', async () => {
  const f = fixture(), controller = f.mount();
  const invalid = {...evidence, resources: [...evidence.resources, {id: 2, source: 'file' as const,
    name: 'bad/path.png', mediaType: 'image/png', base64: 'YQ=='}], nextId: 3};
  expect(await controller.submit(invalid)).toMatchObject({state: 'failed', message: expect.stringContaining('bad/path.png')});
  expect(f.upload).not.toHaveBeenCalled(); expect(f.send).not.toHaveBeenCalled();
  expect(controller.state().attempt).toBeUndefined();
  controller.dispose();
});
