/** @aiPurpose Relay picker intent from the exact injected Document. Never relay privileged library commands. */
import {referenceChannel, referenceSessionMs, validateReferenceCapture, referenceUnavailable} from '@dancingai/inspection-page/local-reference/contract';

if (window === window.top && !Reflect.get(globalThis, referenceChannel)) {
  Reflect.set(globalThis, referenceChannel, true);
  const origin = location.origin;
  let pending: string | undefined, deadline: number | undefined;
  const respond = (requestId: string, state: string, extra: object = {}) =>
    window.postMessage({channel: referenceChannel, direction: 'reply', requestId, state, ...extra}, origin);
  const clear = () => {clearTimeout(deadline); deadline = undefined; pending = undefined;};

  window.addEventListener('message', event => {
    const data = event.data;
    if (event.source !== window || event.origin !== origin || data?.channel !== referenceChannel ||
      data.direction !== 'request' || typeof data.requestId !== 'string' || !/^[0-9a-f]{32}$/.test(data.requestId)) return;
    const {requestId} = data;
    if (data.action === 'cancel' && pending === requestId) {
      clear();
      void chrome.runtime.sendMessage({channel: referenceChannel, action: 'cancel', requestId}).catch(() => {});
      return;
    }
    if (data.action !== 'open' || pending || !navigator.userActivation.isActive ||
      (data.mode !== 'save' && data.mode !== 'import')) return;
    let candidate;
    try {if (data.mode === 'save') candidate = validateReferenceCapture(data.candidate);}
    catch {respond(requestId, 'error', {message: '当前截图不能保存为本机参考。'}); return;}
    pending = requestId;
    deadline = window.setTimeout(clear, referenceSessionMs);
    void chrome.runtime.sendMessage({channel: referenceChannel, action: 'open', requestId, mode: data.mode, candidate})
      .then(reply => {
        if (pending !== requestId) return;
        if (reply?.state === 'review') respond(requestId, 'review');
        else {clear(); respond(requestId, 'error', {message: reply?.message ?? referenceUnavailable});}
      }).catch(() => {
        if (pending === requestId) {clear(); respond(requestId, 'error', {message: referenceUnavailable});}
      });
  });

  chrome.runtime.onMessage.addListener((message, sender) => {
    if (sender.id !== chrome.runtime.id || sender.tab || message?.channel !== referenceChannel ||
      !pending || (message.state !== 'reset' && message.requestId !== pending)) return;
    const requestId = pending;
    clear();
    if (message.state === 'complete') respond(requestId, 'complete', {items: message.items});
    else if (message.state === 'cancelled' || message.state === 'reset') respond(requestId, 'cancelled');
    else respond(requestId, 'error', {message: referenceUnavailable});
    return;
  });
}
