/** @aiPurpose Verify explicit page images and recoverable acquisition failures without losing the editor draft. */
// @vitest-environment jsdom
import {afterEach, expect, it, vi} from 'vitest';
import {captureHtmlPageContext, createPageHtmlProvider} from '../src/context-workspace/html/provider.js';
import {mountContextComposer} from '../src/feedback-ui/context-composer/view.js';
import {captureDocumentScreenshot} from '../src/screenshot-provider.js';
import type {PromptDraft} from '../src/feedback-ui/context-composer/contracts.js';

vi.mock('../src/screenshot-provider.js', () => ({captureDocumentScreenshot: vi.fn()}));
const cleanup: Array<() => void> = [];
afterEach(() => {cleanup.splice(0).forEach(close => close()); vi.restoreAllMocks(); vi.clearAllMocks(); document.body.replaceChildren();});

it('rejects an explicit image failure, restores tools and preserves the original draft and references', async () => {
  const tool = document.createElement('div'); tool.setAttribute('data-dancingai-page-tools', '');
  tool.style.setProperty('visibility', 'visible', 'important'); document.body.append(tool);
  const provider = createPageHtmlProvider(document); cleanup.push(() => provider.dispose());
  vi.mocked(captureDocumentScreenshot).mockResolvedValue({status: 'unavailable', code: 'capture-unsupported'});
  const snapshot = (await captureHtmlPageContext(provider, document, 'structure', new AbortController().signal)).snapshot;
  let draft: PromptDraft = {body: 'My original feedback [#1]', references: [{id: 1, context: snapshot}], nextId: 2, revision: 0};
  const composer = mountContextComposer({document, noun: '反馈', container: tool, persistence: {async request(message) {
    if (message.operation === 'write-draft') draft = {...message.content, revision: draft.revision + 1};
    return {ok: true, draft};
  }}, quickActions: {pageScreenshot: signal => captureHtmlPageContext(provider, document, 'screenshot', signal)}});
  cleanup.push(() => composer.dispose()); await composer.ready;
  const original = composer.getContent();
  const root = tool.querySelector('[data-harness-page-context]')!.shadowRoot!;
  root.querySelector<HTMLButtonElement>('[aria-label="添加页面截图"]')!.click();
  await vi.waitFor(() => expect(root.querySelector('.composer-status')?.textContent).toBe('页面截图失败：当前页面包含无法读取的内容。'));
  expect(composer.getContent()).toEqual(original);
  expect(tool.style.getPropertyValue('visibility')).toBe('visible');
  expect(tool.style.getPropertyPriority('visibility')).toBe('important');
  expect(root.querySelector<HTMLTextAreaElement>('[aria-label="反馈正文"]')!.value).toBe(original.body);
});

it('requires and returns the real page image for a successful explicit screenshot', async () => {
  const provider = createPageHtmlProvider(document); cleanup.push(() => provider.dispose());
  vi.mocked(captureDocumentScreenshot).mockResolvedValue({status: 'captured', artifact: {mimeType: 'image/png', base64: 'YQ==', width: innerWidth, height: innerHeight}});
  const captured = await captureHtmlPageContext(provider, document, 'screenshot', new AbortController().signal);
  expect(captured.visual).toEqual([expect.objectContaining({role: 'page', mediaType: 'image/png', base64: 'YQ=='})]);
  expect(captureDocumentScreenshot).toHaveBeenCalledWith(document, expect.objectContaining({anchor: expect.objectContaining({target: {type: 'region', rect: {x: 0, y: 0, width: innerWidth, height: innerHeight}}})}));
});
