/** @aiPurpose Exercise accessible history controls and StrictMode subscription cleanup with controlled RPC replies. */
// @vitest-environment jsdom
import {act, StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import type {IssueRecord, RpcContractMethod} from '@dancingai/inspection-contracts/protocol';
import {FeedbackHistory} from '../src/v2/history/index.js';
import type {PageV2Scope} from '../src/v2/contracts.js';

const originalScope = {projectId: 'history-ui', sessionId: 'runtime-ui'};
function record(): IssueRecord {
  const absent = {status: 'not-requested' as const};
  return {id: 'retained-issue', revision: 1, scope: {...originalScope, url: 'https://original.test/old'}, type: 'manual_review', target: {type: 'page', anchor: 'https://original.test/old'}, annotation: {content: '保存时的反馈原文', severity: 'suggestion'}, evidence: {state: absent, visual: absent, screenshot: absent, operation: absent, browser: absent, anomaly: absent, diff: absent, timeline: absent, limitations: []}, resolution: {status: 'open'}, createdAt: 100};
}
let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {Object.assign(globalThis, {IS_REACT_ACT_ENVIRONMENT: true}); container = document.createElement('div'); document.body.append(container); root = createRoot(container);});
afterEach(async () => {await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks();});
function fixture() {
  const retained = record(), subscriptions = new Set<unknown>();
  const calls: RpcContractMethod[] = [];
  const scope: PageV2Scope = {key: 'history-ui', session: {id: originalScope.sessionId, projectId: originalScope.projectId, appName: 'Test', connectedAt: 1}, capabilities: ['review-issues'], isCurrent: () => true, transport: {
    getConnectionSnapshot: () => ({status: 'connected', failure: null}), connect: vi.fn(async () => {}), disconnect: vi.fn(async () => {}),
    subscribeConnection(listener) {subscriptions.add(listener); return () => {subscriptions.delete(listener);};}, subscribeEvents: () => () => {},
    async request(request) {
      calls.push(request.method);
      if (request.method === 'get_issues') return {...originalScope, status: 'empty', limit: 25, issues: [], truncated: false};
      if (request.method === 'get_issue_trace') return {status: 'found', trace: {issue: retained, events: [], partial: false, truncated: false, limitations: []}};
      if (request.method === 'get_review_context') return {...originalScope, status: 'not-found', issueId: retained.id};
      throw new Error('Unexpected request');
    },
  }};
  return {scope, retained, subscriptions, calls};
}
function button(label: string): HTMLButtonElement {const found = [...container.querySelectorAll('button')].find(item => item.textContent === label); expect(found, label).toBeDefined(); return found!;}
it('supports empty reading and loaded-only copy without host navigation or image fabrication', async () => {
  const f = fixture();
  await act(async () => root.render(<FeedbackHistory scope={f.scope} component={null} target={null} onSelectComponent={async () => {}} onOpenIssue={() => {}} initialIssue={f.retained} />));
  expect(container.textContent).toContain('当前页面还没有反馈单');
  expect(container.textContent).toContain('保存时的反馈原文');
  expect(container.textContent).toContain('https://original.test/old');
  expect(container.textContent).toContain('此反馈单没有参考图');
  expect(container.textContent).toContain('原上下文未找到或暂不可用');
  expect(container.textContent).not.toContain('上下文读取失败');
  expect(container.textContent).not.toContain('在外部工具打开');
  expect(container.querySelectorAll('img')).toHaveLength(0);
  const count = f.calls.length;
  await act(async () => {button('复制交接摘要').focus(); button('复制交接摘要').click();});
  const copy = container.querySelector<HTMLTextAreaElement>('textarea[aria-label="交接摘要"]');
  expect(copy?.value).toContain('上下文未加载或不可用'); expect(copy?.value).toContain('截图与用户参考图的原始字节不包含');
  expect(f.calls).toHaveLength(count);
  expect(document.activeElement).toBe(button('复制交接摘要'));
});
it('keeps technical identities inside optional details in the default presentation', async () => {
  const f = fixture();
  await act(async () => root.render(<FeedbackHistory scope={f.scope} component={null} target={null} onSelectComponent={async () => {}} onOpenIssue={() => {}} initialIssue={f.retained} />));
  const presentation = container.cloneNode(true) as HTMLElement;
  presentation.querySelectorAll('details').forEach(element => element.remove());
  expect(presentation.textContent).not.toContain(f.retained.id);
  expect(presentation.textContent).not.toContain(originalScope.sessionId);
  expect(presentation.textContent).not.toContain(originalScope.projectId);
});
it('copies the host reading recipe for the exact saved version without extra RPC, with a clipboard fallback', async () => {
  const f = fixture(), format = vi.fn((issue: IssueRecord) => `read ${issue.scope.projectId}/${issue.scope.sessionId}/${issue.id}/${issue.revision}`);
  const writeText = vi.fn(async () => { throw new Error('clipboard denied'); });
  vi.stubGlobal('navigator', {clipboard: {writeText}});
  try {
    await act(async () => root.render(<FeedbackHistory scope={f.scope} component={null} target={null} onSelectComponent={async () => {}} onOpenIssue={() => {}} initialIssue={f.retained} formatIssueHandoff={format} />));
    const count = f.calls.length;
    await act(async () => button('复制给 Agent').click());
    expect(format).toHaveBeenCalledExactlyOnceWith(f.retained);
    expect(writeText).toHaveBeenCalledExactlyOnceWith('read history-ui/runtime-ui/retained-issue/1');
    expect(container.querySelector<HTMLTextAreaElement>('textarea[aria-label="交接摘要"]')?.value).toBe('read history-ui/runtime-ui/retained-issue/1');
    expect(f.calls).toHaveLength(count);
    expect(container.textContent).toContain('无法访问剪贴板');
  } finally {vi.unstubAllGlobals();}
});
it('exposes exact optional host navigation and survives StrictMode setup/cleanup without leaked subscriptions', async () => {
  const f = fixture(), navigate = vi.fn();
  await act(async () => root.render(<StrictMode><FeedbackHistory scope={f.scope} component={null} target={null} onSelectComponent={async () => {}} onOpenIssue={() => {}} onNavigate={navigate} initialIssue={f.retained} /></StrictMode>));
  expect(f.subscriptions.size).toBe(1);
  await act(async () => button('在外部工具打开').click());
  expect(navigate).toHaveBeenCalledExactlyOnceWith({view: 'issue', sessionId: originalScope.sessionId, issueId: f.retained.id, componentId: null});
  await act(async () => root.render(null));
  expect(f.subscriptions.size).toBe(0); expect(f.scope.transport.disconnect).not.toHaveBeenCalled();
});
