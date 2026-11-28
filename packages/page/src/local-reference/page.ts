/** @aiPurpose Request extension UI from Page. Window messages are UI transport only. */
import type {ContextCapture} from '@dancingai/inspection-contracts/context';
import type {PromptResourceInput} from '../feedback-ui/context-composer/contracts.js';
import {referenceChannel, referenceIntent, referenceFiles, referenceSelectionLimit, referenceSessionMs, referenceUnavailable, validateLocalReference, validateReferenceCapture, type ReferenceCapture} from './contract.js';

export function supportsLocalReferences(document: Document) {
  const view = document.defaultView;
  return !!view && view === view.top && /^https?:$/.test(view.location.protocol);
}

export function saveLocalReference(document: Document, button: HTMLButtonElement, capture: ContextCapture) {
  const {snapshot} = capture;
  const selected = capture.visual?.find(image => image.role === 'selected');
  if (snapshot.kind !== 'element' || !selected) throw Error('请先取得选中 HTML 元素的截图。');
  const {tag, text} = snapshot.element;
  const candidate = validateReferenceCapture({
    page: snapshot.page, capturedAt: selected.capturedAt,
    element: {tag, text, id: snapshot.feedbackAnchor?.domId}, image: selected,
  });
  return request(document, button, {mode: 'save', candidate});
}

export async function pickLocalReferences(document: Document, button: HTMLButtonElement, signal: AbortSignal): Promise<PromptResourceInput[] | undefined> {
  const items = await request(document, button, {mode: 'import'}, signal);
  if (items === undefined) return;
  if (!Array.isArray(items) || !items.length || items.length > referenceSelectionLimit) throw Error('插件未返回有效的本机参考。');
  return items.map(validateLocalReference).flatMap(reference => {
    const {metadata, image} = referenceFiles(reference);
    let binary = '';
    for (const byte of new TextEncoder().encode(metadata.text)) binary += String.fromCharCode(byte);
    const provenance = {source: 'file' as const, page: reference.capture.page, capturedAt: reference.capture.capturedAt};
    return [
      {...provenance, name: metadata.name, mediaType: metadata.mediaType, base64: btoa(binary)},
      {...provenance, ...image},
    ];
  });
}

function request(document: Document, button: HTMLButtonElement, input: {mode: 'save'; candidate: ReferenceCapture} | {mode: 'import'}, signal?: AbortSignal): Promise<unknown> {
  const view = document.defaultView;
  if (!view || !supportsLocalReferences(document)) return Promise.reject(Error(referenceUnavailable));
  if (signal?.aborted) return Promise.resolve(undefined);
  const requestId = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join(''), origin = view.location.origin;
  return new Promise((resolve, reject) => {
    function finish(error?: string, data?: unknown) {
      view!.clearTimeout(startTimer);
      view!.clearTimeout(endTimer);
      view!.removeEventListener('message', receive);
      view!.removeEventListener('pagehide', cancel);
      signal?.removeEventListener('abort', cancel);
      if (error) reject(Error(error)); else resolve(data);
    }
    function withdraw() {
      view!.postMessage({channel: referenceChannel, direction: 'request', requestId, action: 'cancel'}, origin);
    }
    function cancel() {
      withdraw();
      finish();
    }
    function receive(event: MessageEvent) {
      const reply = event.data;
      if (event.source !== view || event.origin !== origin || reply?.channel !== referenceChannel ||
        reply.direction !== 'reply' || reply.requestId !== requestId) return;
      if (reply.state === 'accepted') {
        view!.clearTimeout(startTimer);
        startTimer = view!.setTimeout(() => {
          withdraw();
          finish('插件未能打开本机参考窗口，请重试。');
        }, 10_000);
      }
      if (reply.state === 'review') view!.clearTimeout(startTimer);
      if (reply.state === 'cancelled') finish();
      if (reply.state === 'error') finish(typeof reply.message === 'string' ? reply.message.slice(0, 256) : referenceUnavailable);
      if (reply.state === 'complete') finish(undefined, input.mode === 'save' ? true : reply.items);
    }
    let startTimer = view.setTimeout(() => {
      withdraw();
      finish(referenceUnavailable);
    }, 1500);
    const endTimer = view.setTimeout(() => {
      withdraw();
      finish('本机参考选择已超时，请重新打开。');
    }, referenceSessionMs);
    view.addEventListener('pagehide', cancel, {once: true});
    view.addEventListener('message', receive);
    signal?.addEventListener('abort', cancel, {once: true});
    button.dispatchEvent(new view.CustomEvent(referenceIntent, {detail: JSON.stringify({requestId, ...input})}));
  });
}
