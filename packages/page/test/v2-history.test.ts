/** @aiPurpose Verify scope/query races, original media, resolution uncertainty and loaded-only handoff. */
import {describe, expect, it, vi} from 'vitest';
import {isIssueRecord, type GetIssuesParams, type IssueRecord, type IssueSummary, type RpcContractMethod, type RpcMethodParams} from '@dancingai/inspection-contracts/protocol';
import type {PageV2Scope} from '../src/v2/contracts.js';
import {createHistoryController, HISTORY_PAGE_SIZE} from '../src/v2/history/controller.js';
import {loadedHandoff} from '../src/v2/history/model.js';

const origin = {projectId: 'history-test', sessionId: 'runtime-one'};
function issue(id = 'issue-one', revision = 1): IssueRecord {
  const absent = {status: 'not-requested' as const};
  return {id, revision, scope: {...origin, url: 'https://original.test/saved', route: '/saved'}, type: 'manual_review', target: {type: 'component', componentId: 'counter'}, component: {id: 'counter', displayName: 'Original counter', source: {file: 'Original.tsx', line: 12}}, annotation: {content: 'Original annotation', severity: 'bug', author: 'Original author'}, evidence: {state: absent, visual: absent, screenshot: absent, operation: absent, browser: absent, anomaly: absent, diff: absent, timeline: absent, limitations: []}, resolution: {status: 'open'}, createdAt: 100};
}
function trace(value = issue()) {return {status: 'found' as const, trace: {issue: value, events: [], partial: false, truncated: false, limitations: []}};}
function context(id = 'issue-one', projectId = origin.projectId) {
  return {status: 'found', context: {version: 1, scope: {...origin, projectId}, issueId: id, title: 'Original context', sections: [{key: 'state', title: 'Saved state', content: 'Already loaded state value'}], limitations: [], generatedAt: 105, truncated: false}};
}
function summary(value = issue()): IssueSummary {const {resolution: _, evidence: __, ...rest} = value; return {...rest, status: value.resolution.status, evidenceStatus: 'complete'};}
function deferred<T = unknown>() {let resolve!: (value: T) => void; const promise = new Promise<T>(done => {resolve = done;}); return {promise, resolve};}
function setup() {
  let current = true;
  let handler: (method: RpcContractMethod, params: unknown) => Promise<unknown> = async (method, params) => {
    if (method === 'get_issue_trace') return trace(issue((params as {issueId: string}).issueId));
    if (method === 'get_review_context') return context((params as {issueId: string}).issueId);
    if (method === 'get_issues') return {...origin, status: 'empty', limit: HISTORY_PAGE_SIZE, issues: [], truncated: false};
    throw new Error(`Unexpected ${method}`);
  };
  const calls: {method: RpcContractMethod; params: unknown}[] = [];
  const connections = new Set<(value: {status: 'disconnected'; failure: null}) => void>();
  const disconnect = vi.fn(async () => {});
  const scope: PageV2Scope = {key: 'original-admission', session: {id: origin.sessionId, projectId: origin.projectId, appName: 'Fixture', connectedAt: 1}, capabilities: ['review-issues'], isCurrent: () => current, transport: {
    getConnectionSnapshot: () => ({status: current ? 'connected' : 'disconnected', failure: null}), connect: async () => {}, disconnect,
    async request<M extends RpcContractMethod>(request: {method: M; params?: RpcMethodParams<NoInfer<M>>}) {calls.push({method: request.method, params: request.params}); return handler(request.method, request.params);},
    subscribeConnection(listener) {connections.add(listener); return () => {connections.delete(listener);};}, subscribeEvents: () => () => {},
  }};
  const controller = createHistoryController(scope);
  return {scope, controller, calls, disconnect, handler(value: typeof handler) {handler = value;}, withdraw() {current = false; connections.forEach(listener => listener({status: 'disconnected', failure: null}));}, invalidate() {current = false;}, close() {controller.dispose(); expect(connections.size).toBe(0); expect(disconnect).not.toHaveBeenCalled();}};
}

describe('v2 saved feedback', () => {
  it('accepts loaded review context for an original Issue scope that also retains URL and route', async () => {
    const f = setup(); await f.controller.open(issue());
    expect(f.controller.getSnapshot().context).toMatchObject({status: 'ready', value: {status: 'found', context: {scope: origin}}});
    expect(f.controller.getSnapshot().issue?.scope).toMatchObject({url: 'https://original.test/saved', route: '/saved'});
    const count = f.calls.length, text = loadedHandoff(f.controller.getSnapshot());
    expect(text).toContain('Already loaded state value'); expect(text).not.toContain('上下文未加载或不可用'); expect(f.calls).toHaveLength(count); f.close();
  });
  it('rejects an older query after filters change and sends the real filters', async () => {
    const f = setup(), old = deferred();
    f.handler(async (_, params) => (params as GetIssuesParams).status === 'open' ? old.promise : {...origin, status: 'found', limit: HISTORY_PAGE_SIZE, issues: [summary({...issue('question'), annotation: {content: 'Question', severity: 'question'}})], truncated: false});
    const pending = f.controller.setQuery({status: 'open'});
    await f.controller.setQuery({severity: 'question', componentId: 'counter'});
    old.resolve({...origin, status: 'found', limit: HISTORY_PAGE_SIZE, issues: [summary()], truncated: false}); await pending;
    expect(f.controller.getSnapshot().items.map(item => item.id)).toEqual(['question']);
    expect(f.calls[1]?.params).toEqual({severity: 'question', componentId: 'counter', limit: HISTORY_PAGE_SIZE}); f.close();
  });
  it('rejects trace and context from a previous selection', async () => {
    const f = setup(), oldTrace = deferred(), oldContext = deferred();
    f.handler(async (method, params) => {
      const id = (params as {issueId: string}).issueId;
      return method === 'get_issue_trace' ? id === 'old' ? oldTrace.promise : trace(issue(id)) : id === 'old' ? oldContext.promise : context(id);
    });
    const pending = f.controller.open(issue('old')); await f.controller.open(issue('new'));
    oldTrace.resolve(trace(issue('old'))); oldContext.resolve(context('old')); await pending;
    expect(f.controller.getSnapshot().issue?.id).toBe('new'); expect(loadedHandoff(f.controller.getSnapshot())).not.toContain('反馈单 old'); f.close();
  });
  it('query changes fence an in-flight selected Issue and its context', async () => {
    const f = setup(), pendingRead = deferred();
    f.handler(async method => method === 'get_issues' ? {...origin, status: 'empty', limit: HISTORY_PAGE_SIZE, issues: [], truncated: false} : pendingRead.promise);
    const pending = f.controller.open(issue()); await f.controller.setQuery({status: 'resolved'});
    pendingRead.resolve(trace()); await pending;
    expect(f.controller.getSnapshot().issue).toBeNull(); expect(f.controller.getSnapshot().context.status).toBe('idle'); f.close();
  });
  it('withdrawal clears readable content and ignores late replies without disconnecting the borrowed transport', async () => {
    const f = setup(), late = deferred(); f.handler(async () => late.promise);
    const pending = f.controller.openId('issue-one'); f.withdraw(); late.resolve(trace()); await pending;
    expect(f.controller.getSnapshot().issue).toBeNull();
    const count = f.calls.length; await f.controller.refresh(); expect(f.calls).toHaveLength(count); f.close();
  });
  it('rejects a foreign project even when Issue and session match', async () => {
    const f = setup(); f.handler(async method => method === 'get_issue_trace' ? trace({...issue(), scope: {...origin, projectId: 'foreign'}}) : context('issue-one', 'foreign'));
    await f.controller.open(issue()); expect(f.controller.getSnapshot().trace.status).toBe('error'); expect(f.controller.getSnapshot().context.status).toBe('error'); f.close();
  });
  it('uses cursor pagination and refuses a repeated cursor', async () => {
    const f = setup();
    const page = Array.from({length: HISTORY_PAGE_SIZE}, (_, index) => summary({...issue(`issue-${index}`), createdAt: 1000 - index}));
    f.handler(async () => ({...origin, status: 'truncated', limit: HISTORY_PAGE_SIZE, issues: page, truncated: true, nextCursor: 'next-page'}));
    await f.controller.refresh(); await f.controller.loadMore();
    expect(f.calls[1]?.params).toMatchObject({cursor: 'next-page'});
    expect(f.controller.getSnapshot().list).toMatchObject({status: 'error', message: expect.stringContaining('游标')}); expect(f.controller.getSnapshot().items).toHaveLength(HISTORY_PAGE_SIZE); f.close();
  });
  it('copy includes only loaded historical content and explicit omissions without issuing calls', async () => {
    const f = setup(), later = deferred(); f.handler(async () => later.promise);
    const pending = f.controller.open(issue()); const count = f.calls.length;
    const text = loadedHandoff(f.controller.getSnapshot());
    expect(text).toContain('https://original.test/saved'); expect(text).toContain('Original.tsx'); expect(text).toContain('上下文未加载或不可用'); expect(text).not.toContain('Already loaded state value'); expect(f.calls).toHaveLength(count);
    later.resolve(trace()); await pending; f.close();
  });
  it('conflicting resolution retains expectedRevision and note, refreshes facts and never replays automatically', async () => {
    const f = setup(); let revision = 1;
    f.handler(async (method, params) => {
      if (method === 'get_issue_trace') return trace(issue('issue-one', revision));
      if (method === 'get_review_context') return context();
      if (method === 'get_issues') return {...origin, status: 'empty', limit: HISTORY_PAGE_SIZE, issues: [], truncated: false};
      if (method === 'resolve_issue') {revision = 2; return {...origin, status: 'conflict', reason: 'stale-resolution', issueId: 'issue-one', currentRevision: revision};}
      throw new Error('Unexpected');
    });
    await f.controller.open(issue()); await f.controller.resolve(true, '  Investigated  ');
    const writes = f.calls.filter(call => call.method === 'resolve_issue');
    expect(writes).toHaveLength(1); expect(writes[0]?.params).toMatchObject({expectedRevision: 1, action: 'resolve', note: 'Investigated'});
    expect(f.controller.getSnapshot()).toMatchObject({issue: {revision: 2}, resolution: {status: 'saved', result: {status: 'conflict'}}}); f.close();
  });
  it('unknown effects block new decisions after selection changes, reads and remount', async () => {
    const f = setup();
    f.handler(async (method, params) => {
      if (method === 'resolve_issue') throw new Error('reply lost after commit');
      const id = (params as {issueId: string}).issueId; return method === 'get_issue_trace' ? trace(issue(id)) : context(id);
    });
    await f.controller.open(issue()); await f.controller.resolve(true, 'Keep original note');
    await f.controller.open(issue('second')); await f.controller.resolve(true, 'Different note');
    f.controller.dispose(); const remount = createHistoryController(f.scope);
    await remount.open(issue()); await remount.resolve(true, 'No replay');
    expect(remount.getSnapshot().resolution).toMatchObject({status: 'unknown', attempt: {params: {note: 'Keep original note'}}});
    expect(f.calls.filter(call => call.method === 'resolve_issue')).toHaveLength(1); remount.dispose(); f.close();
  });
  it('selection replacement interrupts an outstanding resolution and ignores its late success', async () => {
    const f = setup(), write = deferred();
    f.handler(async (method, params) => method === 'resolve_issue' ? write.promise : method === 'get_issue_trace' ? trace(issue((params as {issueId: string}).issueId)) : context((params as {issueId: string}).issueId));
    await f.controller.open(issue()); const pending = f.controller.resolve(true, 'Original'); await f.controller.open(issue('second'));
    expect(f.controller.getSnapshot().resolution.status).toBe('unknown');
    write.resolve({status: 'updated', issue: {...issue('issue-one', 2), resolution: {status: 'resolved', resolvedAt: 200, note: 'Original'}}}); await pending;
    expect(f.controller.getSnapshot().issue?.id).toBe('second'); expect(f.controller.getSnapshot().resolution).toMatchObject({status: 'unknown', pending: false}); f.close();
  });
  it('loads real screenshot bytes only on demand and rejects substituted capture times', async () => {
    const f = setup(), original = issue();
    original.evidence.screenshot = {status: 'captured', capturedAt: 99, partial: false, truncated: false, limitations: [], references: [{...origin, kind: 'screenshot', id: 'shot', capturedAt: 99, componentId: 'counter'}]};
    expect(isIssueRecord(original)).toBe(true);
    f.handler(async method => method === 'get_issue_trace' ? trace(original) : method === 'get_review_context' ? context() : {...origin, status: 'found', issueId: original.id, referenceId: 'shot', mimeType: 'image/png', width: 1, height: 1, capturedAt: 100, base64: 'YQ=='});
    await f.controller.open(original); expect(f.calls.some(call => call.method === 'get_issue_screenshot')).toBe(false);
    await f.controller.screenshot('shot'); expect(f.controller.getSnapshot().screenshots.shot?.status).toBe('error'); f.close();
  });
  it('reads reference bytes separately with original revision and metadata, omitting bytes from copy', async () => {
    const f = setup(), original = issue();
    const reference = {id: 'reference', role: 'user-reference' as const, name: 'Expected.png', mediaType: 'image/png' as const, byteLength: 1, width: 1, height: 1}; original.referenceImages = [reference];
    f.handler(async method => method === 'get_issue_trace' ? trace(original) : method === 'get_review_context' ? context() : {...origin, status: 'found', issueId: original.id, referenceId: reference.id, expectedRevision: 1, image: {...reference, base64: 'YQ=='}});
    await f.controller.open(original); await f.controller.referenceImage(reference.id);
    expect(f.calls.at(-1)).toMatchObject({method: 'get_issue_reference_image', params: {issueId: original.id, referenceId: reference.id, expectedRevision: 1}});
    expect(f.controller.getSnapshot().references.reference).toMatchObject({status: 'ready', value: {status: 'found'}});
    const text = loadedHandoff(f.controller.getSnapshot()); expect(text).toContain('用户提供参考图'); expect(text).not.toContain('YQ=='); f.close();
  });
  it('revalidates current summary again only after explicit relocation confirmation', async () => {
    const f = setup(), select = vi.fn(async () => {});
    const component = {id: 'counter', displayName: 'Current counter', useSiteId: `dus_${'a'.repeat(32)}`, childCount: 0, flags: {}, lastSeenAt: 200};
    f.handler(async method => method === 'get_issue_trace' ? trace() : method === 'get_review_context' ? context() : {component});
    await f.controller.open(issue()); await f.controller.locate(); expect(select).not.toHaveBeenCalled();
    await f.controller.locate(select); expect(select).toHaveBeenCalledExactlyOnceWith('counter'); expect(f.calls.filter(call => call.method === 'get_component_summary')).toHaveLength(2);
    expect(f.controller.getSnapshot().issue?.component?.displayName).toBe('Original counter'); f.close();
  });
  it('does not dispatch any read after silent authority withdrawal', async () => {
    const f = setup(); f.invalidate(); await f.controller.open(issue()); await f.controller.refresh(); expect(f.calls).toHaveLength(0); f.close();
  });
  it('settles the original unknown attempt slot after remount without enabling replay', async () => {
    const f = setup(), write = deferred();
    f.handler(async method => method === 'resolve_issue' ? write.promise : method === 'get_issue_trace' ? trace() : context());
    await f.controller.open(issue()); const pending = f.controller.resolve(true, 'Original'); f.controller.dispose();
    const remount = createHistoryController(f.scope);
    expect(remount.getSnapshot().resolution).toMatchObject({status: 'unknown', pending: true});
    write.resolve({status: 'updated', issue: {...issue('issue-one', 2), resolution: {status: 'resolved', resolvedAt: 200, note: 'Original'}}}); await pending;
    expect(remount.getSnapshot().resolution).toMatchObject({status: 'unknown', pending: false}); remount.dispose(); f.close();
  });
  it('known resolution and reopening use the latest explicitly loaded revision', async () => {
    const f = setup(); let saved = issue();
    f.handler(async (method, params) => {
      if (method === 'get_issue_trace') return trace(saved);
      if (method === 'get_review_context') return context();
      if (method === 'get_issues') return {...origin, status: 'found', limit: HISTORY_PAGE_SIZE, issues: [summary(saved)], truncated: false};
      const input = params as {action: string; note?: string};
      saved = {...saved, revision: saved.revision + 1, resolution: input.action === 'resolve' ? {status: 'resolved', resolvedAt: 200, ...(input.note ? {note: input.note} : {})} : {status: 'open'}};
      return {status: 'updated', issue: saved};
    });
    await f.controller.open(issue()); await f.controller.resolve(true, 'Resolved'); await f.controller.resolve(false, '');
    expect(f.calls.filter(call => call.method === 'resolve_issue').map(call => call.params)).toMatchObject([{expectedRevision: 1, action: 'resolve'}, {expectedRevision: 2, action: 'reopen'}]);
    expect(f.controller.getSnapshot()).toMatchObject({issue: {revision: 3, resolution: {status: 'open'}}, items: [{revision: 3, status: 'open'}]}); f.close();
  });
  it('ignores reference bytes after a different Issue is selected', async () => {
    const f = setup(), bytes = deferred(), original = issue();
    const reference = {id: 'reference', role: 'user-reference' as const, name: 'Original.png', mediaType: 'image/png' as const, byteLength: 1, width: 1, height: 1}; original.referenceImages = [reference];
    f.handler(async (method, params) => method === 'get_issue_reference_image' ? bytes.promise : method === 'get_issue_trace' ? trace((params as {issueId: string}).issueId === original.id ? original : issue('second')) : context((params as {issueId: string}).issueId));
    await f.controller.open(original); const pending = f.controller.referenceImage(reference.id); await f.controller.open(issue('second'));
    bytes.resolve({...origin, status: 'found', issueId: original.id, referenceId: reference.id, expectedRevision: 1, image: {...reference, base64: 'YQ=='}}); await pending;
    expect(f.controller.getSnapshot().references).toEqual({}); f.close();
  });
  it('rejects substituted reference-image metadata', async () => {
    const f = setup(), original = issue();
    const reference = {id: 'reference', role: 'user-reference' as const, name: 'Original.png', mediaType: 'image/png' as const, byteLength: 1, width: 1, height: 1}; original.referenceImages = [reference];
    f.handler(async method => method === 'get_issue_trace' ? trace(original) : method === 'get_review_context' ? context() : {...origin, status: 'found', issueId: original.id, referenceId: reference.id, expectedRevision: 1, image: {...reference, name: 'Substituted.png', base64: 'YQ=='}});
    await f.controller.open(original); await f.controller.referenceImage(reference.id);
    expect(f.controller.getSnapshot().references.reference).toMatchObject({status: 'error', message: expect.stringContaining('元数据')}); f.close();
  });
  it('loads correctly correlated screenshot bytes and preserves their sampling metadata', async () => {
    const f = setup(), original = issue();
    const sampling = {kind: 'component-viewport-intersection' as const, componentRect: {x: 0, y: 0, width: 2, height: 2}, rect: {x: 0, y: 0, width: 2, height: 2}, viewport: {width: 10, height: 10, deviceScaleFactor: 1}};
    original.evidence.screenshot = {status: 'captured', capturedAt: 99, partial: false, truncated: false, limitations: [], references: [{...origin, kind: 'screenshot', id: 'shot', capturedAt: 99, componentId: 'counter', sampling}]};
    f.handler(async method => method === 'get_issue_trace' ? trace(original) : method === 'get_review_context' ? context() : {...origin, status: 'found', issueId: original.id, referenceId: 'shot', mimeType: 'image/png', width: 2, height: 2, capturedAt: 99, base64: 'YQ==', sampling: {...sampling, rect: {width: 2, height: 2, y: 0, x: 0}}});
    await f.controller.open(original); await f.controller.screenshot('shot');
    expect(f.controller.getSnapshot().screenshots.shot).toMatchObject({status: 'ready', value: {status: 'found', capturedAt: 99, sampling}}); f.close();
  });
  it.each([undefined, {kind: 'rendered-descendant-dom' as const, rootCount: 1}])('rejects substituted composite screenshot basis %j', async basis => {
    const f = setup(), original = issue();
    const sampling = {kind: 'component-viewport-intersection' as const, basis: {kind: 'rendered-descendant-dom' as const, rootCount: 2}, componentRect: {x: 0, y: 0, width: 2, height: 2}, rect: {x: 0, y: 0, width: 2, height: 2}, viewport: {width: 10, height: 10, deviceScaleFactor: 1}};
    original.evidence.screenshot = {status: 'captured', capturedAt: 99, partial: false, truncated: false, limitations: [], references: [{...origin, kind: 'screenshot', id: 'shot', capturedAt: 99, componentId: 'counter', sampling}]};
    const {basis: _original, ...geometry} = sampling;
    f.handler(async method => method === 'get_issue_trace' ? trace(original) : method === 'get_review_context' ? context() : {...origin, status: 'found', issueId: original.id, referenceId: 'shot', mimeType: 'image/png', width: 2, height: 2, capturedAt: 99, base64: 'YQ==', sampling: {...geometry, ...(basis ? {basis} : {})}});
    await f.controller.open(original); await f.controller.screenshot('shot');
    expect(f.controller.getSnapshot().screenshots.shot?.status).toBe('error'); f.close();
  });
});
