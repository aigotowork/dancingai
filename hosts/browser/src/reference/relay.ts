/** @aiPurpose Relay picker intent from the exact injected Document. Never relay privileged library commands. */
import {referenceChannel, referenceIntent, referenceSessionMs, validateReferenceCapture, referenceUnavailable} from '@dancingai/inspection-page/local-reference/contract';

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
      data.direction !== 'request' || data.action !== 'cancel' || !pending || data.requestId !== pending) return;
    const requestId = pending;
    clear();
    void chrome.runtime.sendMessage({channel: referenceChannel, action: 'cancel', requestId}).catch(() => {});
  });

  // A page message and general user activation cannot authorize a chooser. The
  // isolated world must see a trusted click on the actual tool button, and the
  // Page must supply its intent synchronously on that same button.
  const observed = new WeakSet<ShadowRoot>();
  document.addEventListener('click', event => {
    const host = event.target;
    if (!event.isTrusted || !(host instanceof HTMLElement) || !host.matches('[data-dancingai-page-tools]')) return;
    const root = chrome.dom.openOrClosedShadowRoot(host);
    if (!root || observed.has(root)) return;
    observed.add(root);
    root.addEventListener('click', witness, {capture: true});
  }, {capture: true});

  function witness(click: Event) {
    if (!click.isTrusted || pending) return;
    const button = click.composedPath().find(node => node instanceof HTMLButtonElement);
    if (!(button instanceof HTMLButtonElement)) return;
    const mode = button.dataset.daiReferenceAction;
    if (mode !== 'save' && mode !== 'import') return;
    const lifetime = new AbortController();
    window.setTimeout(() => lifetime.abort(), 0);
    button.addEventListener(referenceIntent, event => {
      if (event.target !== button || click.eventPhase === Event.NONE || !(event instanceof CustomEvent) ||
          typeof event.detail !== 'string' || event.detail.length > 740_000) return;
      let data;
      try {data = JSON.parse(event.detail);} catch {return;}
      if (data?.mode !== mode || typeof data.requestId !== 'string' || !/^[0-9a-f]{32}$/.test(data.requestId)) return;
      lifetime.abort();
      open(data.requestId, mode, data.candidate);
    }, {signal: lifetime.signal});
  }

  function open(requestId: string, mode: 'save' | 'import', input: unknown) {
    if (pending) return;
    let candidate;
    try {if (mode === 'save') candidate = validateReferenceCapture(input);}
    catch {respond(requestId, 'error', {message: '当前截图不能保存为本机参考。'}); return;}
    pending = requestId;
    deadline = window.setTimeout(clear, referenceSessionMs);
    void chrome.runtime.sendMessage({channel: referenceChannel, action: 'open', requestId, mode, candidate})
      .then(reply => {
        if (pending !== requestId) return;
        if (reply?.state === 'review') respond(requestId, 'review');
        else {clear(); respond(requestId, 'error', {message: reply?.message ?? referenceUnavailable});}
      }).catch(() => {
        if (pending === requestId) {clear(); respond(requestId, 'error', {message: referenceUnavailable});}
      });
  }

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
