/** Source-generated wire guards and SDK negotiation; no producer build or current user files. */
import assert from 'node:assert/strict';
import {test, after} from 'node:test';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {build} from 'esbuild';
const scratch = await mkdtemp(join(tmpdir(), 'feedback-summary-wire-'));
after(() => rm(scratch, {recursive: true, force: true}));
await build({entryPoints: Object.fromEntries(['local-feedback', 'current-feedback'].flatMap(owner => ['client', 'validators'].map(file => [owner + '-' + file, new URL(`../src/${owner}/${file}.ts`, import.meta.url).pathname]))), bundle: true, platform: 'node', format: 'esm', outdir: scratch, outExtension: {'.js': '.mjs'}, logLevel: 'silent'});
const local = await import(pathToFileURL(join(scratch, 'local-feedback-client.mjs')));
const current = await import(pathToFileURL(join(scratch, 'current-feedback-client.mjs')));
const localGuards = await import(pathToFileURL(join(scratch, 'local-feedback-validators.mjs')));
const currentGuards = await import(pathToFileURL(join(scratch, 'current-feedback-validators.mjs')));
const summary = {kind: 'summary', address: 'other/comment.md', schema: 'feedback-annotation', fingerprint: 'original', model: 'invalid', description: 'Retained title', resourceCount: 2, omittedFields: ['preview'], target: {ref: './source.ts', kind: 'file', resolution: 'unchecked'}};
const coverage = {scope: {include: ['.'], exclude: [], ignore: 'none'}, complete: false, truncated: false, observation: 'per-file', formats: ['markdown'], omissions: [{reason: 'unreadable', subject: {path: 'bad.md'}}], ignore: {policy: 'none', sources: []}, freshness: 'content-verified', change_detection: 'filesystem'};
const result = {items: [summary], coverage, diagnostics: [{code: 'invalid_model', message: 'Missing required status'}], relations: {validity: 'unchecked'}};
const read = {state: 'valid', record: {address: summary.address, metadata: {schema: 'feedback-annotation', status: 'open', target: {kind: 'file', ref: './source.ts'}}, content: 'Original complete body'}, fingerprint: 'now'};

for (const [name, guards, methods] of [['local-feedback', localGuards, ['list', 'target']], ['current-feedback', currentGuards, ['list']]]) {
  const validate = name === 'local-feedback' ? guards.validateLocalFeedbackResponse : guards.validateCurrentFeedbackResponse;
  for (const method of methods) test(`${name} ${method} preserves bounded summary identity and refuses complete-record or mixed payloads`, () => {
    const answer = {protocol: name + '/v2', callId: 'original', method, result};
    assert.equal(validate(answer), true, JSON.stringify(validate.errors));
    assert.equal(validate({...answer, result: {...result, items: [read]}}), false);
    assert.equal(validate({...answer, result: {...result, items: [{...summary, record: read.record}]}}), false);
    assert.equal(validate({...answer, protocol: name + '/v1'}), false);
    const full = {...answer, method: 'read', result: {...result, items: [read]}};
    assert.equal(validate(full), true, JSON.stringify(validate.errors));
    assert.equal(validate({...full, result}), false);
  });
}

test('current SDK refuses old discovery before any list or write dispatch', async () => {
  let calls = 0;
  await assert.rejects(current.openCurrentFeedbackClient({origin: 'http://127.0.0.1:5678', projectId: 'p', instanceId: 'i', fetch: async () => {calls++; return Response.json({protocol: 'current-feedback/v1', projectId: 'p', instanceId: 'i', writable: true, knowledge: 'current-content-only'});}}), error => error.outcome === 'not-admitted');
  assert.equal(calls, 1);
});

test('local SDK refuses old discovery before acquiring a directory grant', async () => {
  let calls = 0;
  await assert.rejects(local.openLocalFeedbackClient({origin: 'http://127.0.0.1:5678', fetch: async () => {calls++; return Response.json({protocol: 'local-feedback/v1', instanceId: 'i', roots: []});}}), error => error.outcome === 'not-admitted');
  assert.equal(calls, 1);
});

test('v2 SDK list remains a summary and selection makes one independent fresh direct read', async () => {
  const requests = [];
  const client = await current.openCurrentFeedbackClient({origin: 'http://127.0.0.1:5678', projectId: 'p', instanceId: 'i', fetch: async (_url, init) => {
    if (init.method !== 'POST') return Response.json({protocol: 'current-feedback/v2', projectId: 'p', instanceId: 'i', writable: true, knowledge: 'current-content-only'});
    const request = JSON.parse(init.body); requests.push(request);
    return Response.json({protocol: 'current-feedback/v2', callId: request.callId, method: request.method, result: request.method === 'list' ? result : {...result, items: [read], direct: {kind: 'direct', paths: [summary.address]}}});
  }});
  const list = await client.list({limit: 10}); assert.deepEqual(list, result); assert.equal(requests.length, 1);
  assert.equal(list.items[0].preview, undefined); assert.equal('record' in list.items[0], false);
  const detail = await client.read({address: list.items[0].address});
  assert.equal(detail.items[0].record.content, 'Original complete body'); assert.equal(detail.items[0].fingerprint, 'now');
  assert.deepEqual(requests.map(item => item.method), ['list', 'read']);
});
