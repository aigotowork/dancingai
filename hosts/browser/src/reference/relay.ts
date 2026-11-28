/** @aiPurpose Relay picker intent from the exact injected Document. Never relay privileged library commands. */
import {referenceChannel, referenceIntent, referenceSessionMs, validateReferenceCapture, referenceUnavailable} from '@dancingai/inspection-page/local-reference/contract';

if (window === window.top && !Reflect.get(globalThis, referenceChannel)) {
  Reflect.set(globalThis, referenceChannel, true);
  const origin = location.origin;
  let pending: {requestId: string; port: chrome.runtime.Port; deadline: number} | undefined;
  const respond = (requestId: string, state: string, extra: object = {}) =>
    window.postMessage({channel: referenceChannel, direction: 'reply', requestId, state, ...extra}, origin);
  function clear() {
    const previous = pending;
    pending = undefined;
    if (previous) {clearTimeout(previous.deadline); previous.port.disconnect();}
  }

  window.addEventListener('message', event => {
    const data = event.data;
    if (event.source !== window || event.origin !== origin || data?.channel !== referenceChannel ||
      data.direction !== 'request' || data.action !== 'cancel' || !pending || data.requestId !== pending.requestId) return;
    clear();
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
    let port: chrome.runtime.Port;
    try {port = chrome.runtime.connect({name: referenceChannel});}
    catch {respond(requestId, 'error', {message: referenceUnavailable}); return;}
    pending = {requestId, port, deadline: window.setTimeout(clear, referenceSessionMs)};
    port.onDisconnect.addListener(() => {
      if (pending?.port !== port) return;
      clear();
      respond(requestId, 'error', {message: '本机参考窗口已结束，请重新打开。'});
    });
    port.onMessage.addListener(reply => {
      if (pending?.port !== port) return;
      if (reply?.state === 'review') {respond(requestId, 'review'); return;}
      clear();
      if (reply?.state === 'complete') respond(requestId, 'complete', {items: reply.items});
      else if (reply?.state === 'cancelled') respond(requestId, 'cancelled');
      else respond(requestId, 'error', {message: reply?.message ?? referenceUnavailable});
    });
    try {port.postMessage({mode, candidate, url: location.href});}
    catch {clear(); respond(requestId, 'error', {message: referenceUnavailable}); return;}
    respond(requestId, 'accepted');
  }
}
