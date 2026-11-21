/** @aiPurpose Verify project-bound offline discovery, bounded pagination and drain before storage release. */
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {expect, it, vi} from 'vitest';
import type {IssueRecord} from '@dancingai/inspection-contracts/protocol';
import {createLocalInspectionBinding, FileStorage, VolatileStorage} from '../../../src/inspection/server/index.js';

function issue(sessionId: string, id: string, createdAt: number): IssueRecord {
  const absent = {status: 'not-requested' as const};
  return {id, revision: 1, scope: {projectId: 'project', sessionId, route: '/old'}, type: 'manual_review', target: {type: 'region', rect: {x: 0, y: 0, width: 20, height: 20}}, annotation: {content: 'Original observation', severity: 'bug'}, resolution: {status: 'open'}, createdAt,
    evidence: {state: absent, visual: absent, screenshot: absent, operation: absent, browser: absent, anomaly: absent, diff: absent, timeline: absent, limitations: []}};
}
it('pages retained sessions and canonical Issue summaries after persistent reopen without Runtime authority', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'inspection-catalog-'));
  const storage = new FileStorage({directory}), binding = createLocalInspectionBinding({projectId: 'project', storage});
  const catalog = binding.inspection.createRetainedCatalog({projectId: 'project', authorityId: 'original'});
  try {
    expect(await catalog.sessions()).toMatchObject({status: 'unavailable', reason: 'binding-closed'});
    await binding.open();
    for (const value of [issue('a', 'a-1', 10), issue('a', 'a-2', 20), issue('b', 'b-1', 30)]) await storage.issues.create(value.scope, value);
    await binding.close(); await binding.open(); expect(binding.inspection.listSessions()).toEqual([]);
    const first = await catalog.sessions({limit: 1}); expect(first).toMatchObject({status: 'ok', authorityId: 'original', projectId: 'project', sessions: [{sessionId: 'b', issueCount: 1}], nextCursor: 'b', truncated: true});
    const second = await catalog.sessions({limit: 1, cursor: 'b'}); expect(second).toMatchObject({status: 'ok', sessions: [{sessionId: 'a', issueCount: 2}], truncated: false});
    const page = await catalog.issues({retainedSessionId: 'a', limit: 1}); expect(page).toMatchObject({status: 'ok', issues: [{id: 'a-2', revision: 1, status: 'open'}], nextCursor: 'a-2'});
    expect(await catalog.issues({retainedSessionId: 'a', limit: 1, cursor: 'a-2'})).toMatchObject({status: 'ok', issues: [{id: 'a-1'}], truncated: false});
    if (page.status === 'ok') expect(Object.isFrozen(page.issues[0]?.annotation)).toBe(true);
    expect(await catalog.issues({retainedSessionId: 'missing'})).toMatchObject({status: 'not-found'});
    await expect(catalog.sessions({limit: 101})).rejects.toThrow(TypeError);
    expect(() => binding.inspection.createRetainedCatalog({projectId: 'other', authorityId: 'original'})).toThrow(TypeError);
  } finally {await binding.close(); await rm(directory, {recursive: true, force: true});}
});
it('rejects wrong-scope records and drains accepted catalogue work before disposal', async () => {
  const storage = new VolatileStorage(), binding = createLocalInspectionBinding({projectId: 'project', storage});
  const catalog = binding.inspection.createRetainedCatalog({projectId: 'project', authorityId: 'original'});
  await binding.open();
  try {
    const value = issue('retained', 'one', 10); await storage.issues.create(value.scope, value);
    const spy = vi.spyOn(storage, 'listScopes');
    spy.mockResolvedValueOnce({scopes: [{projectId: 'other', sessionId: 'retained', issueCount: 1, oldestIssueAt: 10, newestIssueAt: 10}], truncated: false});
    expect(await catalog.sessions()).toMatchObject({status: 'unavailable', reason: 'invalid-record'});
    const original = storage.listScopes.bind(storage); let release!: () => void; const gate = new Promise<void>(resolve => {release = resolve;});
    spy.mockImplementationOnce(async (...args) => {await gate; return original(...args);});
    const dispose = vi.spyOn(storage, 'dispose'), reading = catalog.sessions(), closing = binding.close();
    expect(await catalog.sessions()).toMatchObject({status: 'unavailable', reason: 'binding-closed'}); expect(dispose).not.toHaveBeenCalled();
    release(); expect(await reading).toMatchObject({status: 'ok'}); await closing; expect(dispose).toHaveBeenCalledOnce();
  } finally {await binding.close();}
});
