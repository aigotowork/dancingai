// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import {savedBatch} from './service-feedback/fixtures.js';
import type {FeedbackSubmitInput, FeedbackClient} from '@dancingai/api/feedback';
import type { ContextComposer } from '@dancingai/inspection-page/feedback-ui/context-composer';
import { ConnectedFeedbackComposer } from '../src/service-feedback/composer.js';
import type { PageV2RootOptions } from '../src/v2/contracts.js';
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
afterEach(() => { localStorage.clear(); sessionStorage.clear(); vi.restoreAllMocks(); });
async function fixture(spaces = ['a', 'b']) {
  Object.defineProperty(navigator, 'locks', { configurable: true, value: { request: async (_key: string, fn: () => unknown) => fn() } });
  const create = vi.fn(async (originalRequest: unknown) => ({ state: 'unknown', serverId: 'server', spaceId: 'a', originalRequest }));
  const lookup = vi.fn(async () => ({ state: 'found', result: savedBatch(create.mock.calls[0]![0] as FeedbackSubmitInput, 'record') }));
  const client = {
    discovery: {
      protocol: 'feedback-service/v5',
      endpoint: 'https://feedback.test/team/',
      profile: 'feedback-only',
      access: { mode: 'session' },
      server: { id: 'server', name: 'Server' },
      actor: { id: 'actor' },
      spaces: spaces.map((id) => ({ id, name: id, capabilities: { create: true, reply: true, setStatus: true, handling: true, observeCurrent: false, attachmentUpload: true } })),
    },
    submitFeedback: create,
    lookupRequest: lookup,
  } as unknown as FeedbackClient;
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host); const composer: { current: ContextComposer | null } = { current: null };
  await act(async () => root.render(<ConnectedFeedbackComposer options={{ document, role: 'subject' } as PageV2RootOptions} service={{ client, isCurrent: () => true, subscribe: () => () => {} }} composer={composer} open onMounted={() => {}} onBrowse={() => {}} onClose={() => {}} />));
  const workspace = () => host.querySelector('[data-harness-ideas]')!.shadowRoot!;
  const editor = () => workspace().querySelector('[data-harness-page-context]')!.shadowRoot!;
  const body = () => editor().querySelector<HTMLTextAreaElement>('[aria-label="反馈正文"]')!;
  const write = async (text: string) => { await act(async () => { body().value = text; body().dispatchEvent(new Event('input')); }); };
  const click = async (label: string) => { await act(async () => { const button = [...host.querySelectorAll('button'), ...workspace().querySelectorAll('button'), ...editor().querySelectorAll('button')].find((item) => item.textContent === label || item.getAttribute('aria-label') === label)!; button.click(); }); };
  const choose = async (id: string) => { await act(async () => { const select = workspace().querySelector<HTMLSelectElement>('[aria-label="反馈空间"]')!; select.value = id; select.dispatchEvent(new Event('change', { bubbles: true })); }); await click('打开空间草稿'); };
  return { host, workspace, composer, body, write, click, choose, create, lookup, dispose: async () => { await act(async () => root.unmount()); host.remove(); } };
}
it('explicit destination switch preserves each draft and leaves unscoped content unadopted', async () => {
  const f = await fixture();
  try {
    await f.write('unscoped');
    await f.choose('a');
    expect(f.body().value).toBe('');
    await f.write('draft a');
    await f.choose('b');
    expect(f.body().value).toBe('');
    await f.write('draft b');
    await f.choose('a');
    expect(f.body().value).toBe('draft a');
    await f.choose('');
    expect(f.body().value).toBe('unscoped');
    expect(f.create).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
  } finally { await f.dispose(); }
});
it('correlated lookup unlocks unknown submission without replay or changing newer prose', async () => {
  const f = await fixture(['a']);
  try {
    await f.write('original');
    await f.click('提交反馈');
    await f.write('newer prose');
    await f.click('核对原请求结果');
    expect(f.lookup).toHaveBeenCalledTimes(1);
    expect(f.create).toHaveBeenCalledTimes(1);
    expect(f.body().value).toBe('newer prose');
    expect(f.workspace().textContent).not.toContain('原请求详情');
    expect(f.body().value).toBe('newer prose');
    expect(f.create).toHaveBeenCalledTimes(1);
    await f.click('提交反馈');
    expect(f.create).toHaveBeenCalledTimes(2);
    expect((f.create.mock.calls[1]![0] as FeedbackSubmitInput).conversations[0]!.comments[0]!.body).toBe('newer prose');
  } finally { await f.dispose(); }
});
it('sends a new idea after a saved feedback without turning it into an unknown earlier request', async () => {
  const f = await fixture(['a']);
  f.create.mockImplementation(async (originalRequest: unknown) => savedBatch(f.create.mock.calls.at(-1)![0] as FeedbackSubmitInput, `saved-${f.create.mock.calls.length}`));
  try {
    await f.write('first feedback');
    await f.click('提交反馈');
    expect(f.body().value).toBe('');
    await f.write('second feedback');
    await f.click('提交反馈');
    expect(f.create).toHaveBeenCalledTimes(2);
    const first = f.create.mock.calls[0]![0] as FeedbackSubmitInput; const second = f.create.mock.calls[1]![0] as FeedbackSubmitInput;
    expect(first.conversations[0]!.comments[0]!.body).toBe('first feedback');
    expect(second.conversations[0]!.comments[0]!.body).toBe('second feedback');
    expect(second.requestId).not.toBe(first.requestId);
    expect(f.host.textContent).not.toContain('原提交结果待核对');
    expect(f.lookup).not.toHaveBeenCalled();
  } finally { await f.dispose(); }
});
it('allows an explicit new send of edited content after a known result while suppressing an unchanged duplicate', async () => {
  const f = await fixture(['a']);
  f.create.mockImplementation(async () => savedBatch(f.create.mock.calls.at(-1)![0] as FeedbackSubmitInput, `saved-${f.create.mock.calls.length}`));
  try {
    await f.write('first feedback');
    await f.click('提交反馈');
    await f.click('提交反馈');
    expect(f.create).toHaveBeenCalledTimes(1);
    await f.write('edited feedback');
    await f.click('提交反馈');
    expect(f.create).toHaveBeenCalledTimes(2);
    expect((f.create.mock.calls[1]![0] as FeedbackSubmitInput).conversations[0]!.comments[0]!.body).toBe('edited feedback');
    expect(f.lookup).not.toHaveBeenCalled();
  } finally { await f.dispose(); }
});

it('preserves new prose written while the original request is pending', async () => {
  const f = await fixture(['a']);
  let finish!: (value: unknown) => void;
  f.create.mockImplementation(() => new Promise(resolve => {finish = resolve;}));
  try {
    await f.write('submitted original'); await f.click('提交反馈');
    await f.write('next draft typed during pending');
    await act(async () => {finish(savedBatch(f.create.mock.calls[0]![0] as FeedbackSubmitInput, 'saved'));});
    expect(f.body().value).toBe('next draft typed during pending');
    expect(await f.composer.current!.flush()).toBe(true);
    expect(f.create).toHaveBeenCalledTimes(1);
  } finally {await f.dispose();}
});
it('shows a partial native receipt and preserves recovery without a second send', async () => {
  const f = await fixture(['a']);
  f.create.mockImplementation(async value => {
    const receipt = savedBatch(value as FeedbackSubmitInput);
    if (receipt.state !== 'returned' || !receipt.result.ok) throw Error('fixture');
    receipt.result.value.state = 'partial';
    receipt.result.value.steps[0]!.effect = 'unknown';
    return receipt;
  });
  try {
    await f.write('Original partial'); await f.click('提交反馈');
    expect(f.workspace().querySelector<HTMLElement>('.ideas-library')!.hidden).toBe(true);
    await f.click('反馈记录');
    expect(f.workspace().querySelector<HTMLElement>('.ideas-library')!.hidden).toBe(false);
    expect(f.workspace().textContent).toContain('部分内容已保存');
    expect(f.workspace().querySelector('[aria-label="原提交逐项结果"]')!.textContent).toContain('待核对');
    expect(f.workspace().querySelector('[aria-label="原提交逐项结果"]')!.textContent).toContain('已保存');
    expect(f.workspace().querySelector<HTMLTextAreaElement>('[aria-label="原提交完整收据"]')!.value).toContain('"state": "partial"');
    expect(f.body().value).toBe('Original partial');
    expect(f.create).toHaveBeenCalledTimes(1);
    await f.click('核对原请求结果');
    expect(f.lookup).toHaveBeenCalledTimes(1);
    expect(f.create).toHaveBeenCalledTimes(1);
  } finally {await f.dispose();}
});
