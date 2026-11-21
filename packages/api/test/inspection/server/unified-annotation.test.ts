import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import Database from 'better-sqlite3';
import {describe, expect, it} from 'vitest';
import {FileStorage, createLocalRepositories, createSqliteRepositories, migrateSqliteRepositories} from '../../../src/inspection/server/index.js';
import {issueBundle, setupFoundation} from './service-fixtures.js';

const scope = {projectId: 'project', sessionId: 'runtime'};
const resolve = {issueId: 'issue-same', action: 'resolve' as const, expectedRevision: 1, clientMutationId: 'close', note: 'Verified original evidence', author: 'Reviewer'};

describe('canonical retained Annotation authority', () => {
  it('reads original files without rewriting and preserves handling and original receipts across reopen', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'inspection-annotation-'));
    const path = join(directory, 'dancingai-storage.json');
    const bundle = issueBundle(scope.projectId, scope.sessionId);
    const original = JSON.stringify({version: 1, state: {issues: [bundle.issue], timeline: bundle.events, resolutionMutations: []}});
    await writeFile(path, original);
    let storage = new FileStorage({directory});
    try {
      await storage.open();
      expect(await readFile(path, 'utf8')).toBe(original);
      expect((await storage.issues.readAnnotation!(scope, bundle.issue.id))?.annotation).toMatchObject({address: bundle.issue.id, metadata: {schema: 'feedback-annotation', status: 'open'}});
      const closed = await storage.issues.resolve(scope, resolve);
      expect(closed).toMatchObject({status: 'updated', issue: {revision: 2, resolution: {status: 'resolved'}}});
      await storage.dispose();
      const saved = JSON.parse(await readFile(path, 'utf8')).state.issues[0];
      expect(saved.schema).toBe('inspection-annotation/1');
      expect(saved.context.evidence).toEqual(bundle.issue.evidence);
      expect(saved.context).not.toHaveProperty('resolution');
      expect(saved).not.toHaveProperty('status');
      expect(saved.annotation.metadata.status).toBe('resolved');
      expect(saved.responses[0].metadata.handling.basis.revision).toBe(1);
      storage = new FileStorage({directory});
      await storage.open();
      expect(await storage.issues.resolve(scope, {...resolve, clientMutationId: 'stale'})).toMatchObject({status: 'conflict', currentRevision: 2});
      await storage.issues.resolve(scope, {...resolve, action: 'reopen', expectedRevision: 2, clientMutationId: 'reopen'});
      expect(await storage.issues.resolve(scope, resolve)).toEqual(closed);
      const current = await storage.issues.readAnnotation!(scope, bundle.issue.id);
      expect(current?.revision).toBe(3);
      expect(current?.responses).toHaveLength(2);
      expect(current?.context.evidence).toEqual(bundle.issue.evidence);
      expect(await storage.issues.readAnnotation!({...scope, sessionId: 'other'}, bundle.issue.id)).toBeUndefined();
    } finally {await storage.dispose(); await rm(directory, {recursive: true, force: true});}
  });

  for (const kind of ['file', 'sqlite'] as const) it(`retains canonical state through ${kind} foundation transactions and history reads`, async () => {
    const directory = await mkdtemp(join(tmpdir(), `annotation-${kind}-`));
    const filename = join(directory, 'data.sqlite');
    if (kind === 'sqlite') await migrateSqliteRepositories({filename});
    const repositories = kind === 'file' ? createLocalRepositories({directory}) : createSqliteRepositories({filename});
    const fixture = await setupFoundation(repositories);
    const selected = {projectId: fixture.project.id, sessionId: fixture.binding.id};
    const bundle = issueBundle(selected.projectId, selected.sessionId);
    try {
      await fixture.app.issues.retain(fixture.context, {reviewSessionId: fixture.review.id, runtimeSessionId: selected.sessionId}, bundle, 'retain');
      for (const [action, expectedRevision] of [['resolve', 1], ['reopen', 2]] as const) {
        await repositories.transaction(selected.projectId, async tx => {
          const evidence = await tx.evidence(selected.projectId);
          await evidence.issues.resolve(selected, {...resolve, action, expectedRevision, clientMutationId: action});
        });
      }
      await repositories.read(selected.projectId, async tx => {
        const evidence = await tx.evidence(selected.projectId);
        const value = await evidence.issues.readAnnotation!(selected, bundle.issue.id);
        expect(value?.responses).toHaveLength(2);
        expect(value?.annotation.metadata.status).toBe('open');
        expect(value?.context.evidence).toEqual(bundle.issue.evidence);
      });
      await repositories.transaction(selected.projectId, async tx => {
        const evidence = await tx.evidence(selected.projectId);
        expect(await evidence.issues.handleAnnotation!(selected, bundle.issue.id, {action: 'report', expectedRevision: 3, note: 'Ready to review'})).toMatchObject({status: 'updated', value: {revision: 4, annotation: {metadata: {status: 'addressed'}}}});
      });
      await repositories.read(selected.projectId, async tx => {
        const evidence = await tx.evidence(selected.projectId);
        expect((await evidence.issues.readAnnotation!(selected, bundle.issue.id))?.annotation.metadata.status).toBe('addressed');
      });
      const history = await fixture.app.issues.listHistory(fixture.context, fixture.review.id);
      expect(history.records[0]).toMatchObject({id: bundle.issue.id, revision: 4, resolution: {status: 'open'}});
      let saved;
      if (kind === 'file') saved = JSON.parse(await readFile(join(directory, 'dancingai-storage.json'), 'utf8')).state.evidence.issues[0];
      else {
        const db = new Database(filename, {readonly: true});
        try {saved = JSON.parse((db.prepare('SELECT data FROM foundation_issues').get() as {data: string}).data);} finally {db.close();}
      }
      expect(saved.schema).toBe('inspection-annotation/1');
      expect(saved.responses).toHaveLength(3);
      expect(saved.context).not.toHaveProperty('annotation');
      expect(saved.context).not.toHaveProperty('resolution');
    } finally {await fixture.app.dispose(); await rm(directory, {recursive: true, force: true});}
  });
});

it('preserves logical legacy IDs and custom status vocabulary through unrelated retained writes', async () => {
  const {MemoryStorageCore} = await import('../../../src/inspection/server/storage/memory-storage.js');
  const {retainedAnnotation} = await import('../../../src/inspection/server/storage/annotation.js');
  const bundle = issueBundle(scope.projectId, scope.sessionId, 'legacy:stable-id');
  const annotation = retainedAnnotation(bundle.issue);
  annotation.annotation.metadata.status = 'external-triage';
  const core = new MemoryStorageCore('volatile', {});
  core.open({issues: [annotation], timeline: bundle.events, resolutionMutations: []});
  try {
    expect((await core.issues.readAnnotation!(scope, bundle.issue.id))?.annotation.address).toBe('legacy:stable-id');
    expect((await core.issues.readAnnotation!(scope, bundle.issue.id))?.annotation.metadata.status).toBe('external-triage');
    expect(await core.issues.handleAnnotation!(scope, bundle.issue.id, {action: 'report', expectedRevision: 1})).toMatchObject({status: 'conflict'});
    await core.timeline.append(scope, {...bundle.events[0]!, id: 'later-event'});
    expect(core.canonicalSnapshot().issues[0]?.annotation.metadata.status).toBe('external-triage');
    expect(core.snapshot().issues[0]?.resolution.status).toBe('open');
  } finally {await core.close();}
});

it('exposes native read, handling and resource replies through the contract-derived caller and retained authority', async () => {
  const {createInspectionCaller} = await import('../../../src/inspection/transport/inspection/client.js');
  const {createIssueRpcApplication} = await import('../../../src/inspection/server/issues/application.js');
  const {createLiveStorage} = await import('../../../src/inspection/server/transport/live-storage.js');
  const {RPC_METHODS} = await import('@dancingai/inspection-contracts/protocol');
  const fixture = await setupFoundation(createLocalRepositories());
  const selected = {projectId: fixture.project.id, sessionId: fixture.binding.id};
  const bundle = issueBundle(selected.projectId, selected.sessionId);
  try {
    await fixture.app.live.create(fixture.context, selected.sessionId, bundle);
    const application = createIssueRpcApplication({sessions: {getProjectId: id => id === selected.sessionId ? selected.projectId : undefined}, storage: createLiveStorage(fixture.app, fixture.context), storageMode: 'volatile'});
    const caller = createInspectionCaller({async request(request) {
      const response = await application.handle({id: 'native', type: 'request', method: request.method, sessionId: request.sessionId, params: request.params} as never,
        {async callRuntime() {throw new Error('Native handling must use retained authority');}});
      if (!response.ok) throw Object.assign(new Error(response.error.message), {code: response.error.code});
      return response.result;
    }}, {resultContext: () => ({projectId: selected.projectId})});
    const issueId = bundle.issue.id, sessionId = selected.sessionId;
    expect(await caller[RPC_METHODS.getInspectionAnnotation]({sessionId, params: {issueId}})).toMatchObject({result: {status: 'found', value: {revision: 1}}});
    const request = {id: 'agent-material', expectedRevision: 1, content: '', resources: [{address: 'agent-image', content: '', metadata: {schema: 'feedback-resource' as const, location: {uri: 'data:text/plain;base64,cmVzdWx0'}, name: 'result.txt', mediaType: 'text/plain', byteLength: 6}}]};
    expect(await caller[RPC_METHODS.replyInspectionAnnotation]({sessionId, params: {issueId, request}})).toMatchObject({result: {status: 'created', value: {revision: 2, annotation: {metadata: {status: 'open'}}}, response: {address: 'agent-material', metadata: {outputs: ['agent-image']}}}});
    expect(await caller[RPC_METHODS.replyInspectionAnnotation]({sessionId, params: {issueId, request}})).toMatchObject({result: {status: 'existing'}});
    expect(await caller[RPC_METHODS.replyInspectionAnnotation]({sessionId, params: {issueId, request: {...request, content: 'Different'}}})).toMatchObject({result: {status: 'conflict'}});
    expect(await caller[RPC_METHODS.handleInspectionAnnotation]({sessionId, params: {issueId, request: {action: 'report', expectedRevision: 1}}})).toMatchObject({result: {status: 'conflict'}});
    expect(await caller[RPC_METHODS.handleInspectionAnnotation]({sessionId, params: {issueId, request: {action: 'report', expectedRevision: 2, note: 'Implemented'}}})).toMatchObject({result: {status: 'updated', value: {revision: 3, annotation: {metadata: {status: 'addressed'}}}}});
    expect(await caller[RPC_METHODS.replyInspectionAnnotation]({sessionId, params: {issueId, request: {id: 'agent-followup', replyTo: 'agent-material', content: 'Further details', expectedRevision: 3}}})).toMatchObject({result: {status: 'created', response: {metadata: {reply_to: 'agent-material', thread: issueId}}}});
  } finally {await fixture.app.dispose();}
});


it('preserves canonical Responses and native status when capture is seeded through the retained service', async () => {
  const {retainedAnnotation} = await import('../../../src/inspection/server/storage/annotation.js');
  const {InspectionAnnotationAggregate} = await import('@dancingai/inspection-contracts/values');
  const fixture = await setupFoundation(createLocalRepositories());
  const selected = {projectId: fixture.project.id, sessionId: fixture.binding.id};
  const bundle = issueBundle(selected.projectId, selected.sessionId);
  const source = retainedAnnotation(bundle.issue);
  const replied = new InspectionAnnotationAggregate(source).reply({id: 'pre-retention', expectedRevision: 1, content: 'Original local discussion'});
  if (replied.status !== 'created') throw new Error('Expected reply');
  const reported = new InspectionAnnotationAggregate(replied.value).handle({action: 'report', expectedRevision: 2, note: 'Prepared locally'}, 200);
  if (reported.status !== 'updated') throw new Error('Expected processing');
  try {
    const dto = {...bundle.issue, revision: 3};
    await fixture.app.issues.retain(fixture.context, {reviewSessionId: fixture.review.id, runtimeSessionId: selected.sessionId}, {...bundle, issue: dto, annotation: reported.value}, 'canonical-capture');
    const current = await fixture.app.live.readAnnotation(fixture.context, selected.sessionId, dto.id);
    expect(current?.annotation.metadata.status).toBe('addressed');
    expect(current?.responses).toHaveLength(2);
    expect(current?.resources).toEqual(reported.value.resources);
    const traced = await fixture.app.live.trace(fixture.context, selected.sessionId, {issueId: dto.id});
    expect(traced).toMatchObject({status: 'found', trace: {issue: dto}});
  } finally {await fixture.app.dispose();}
});
