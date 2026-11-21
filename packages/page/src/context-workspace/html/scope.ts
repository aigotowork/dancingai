/** @aiPurpose Revoke live HTML acquisition on URL changes while preserving already frozen user material. */
import {createPageHtmlProvider} from "./provider.js";

type LocationListener = (force?: boolean) => void;
const watchers = new WeakMap<Document, {listeners: Set<LocationListener>; dispose(): void}>();

function watchLocation(document: Document, listener: LocationListener) {
  const view = document.defaultView!;
  let watcher = watchers.get(document);
  if (!watcher) {
    const events = new view.AbortController(), history = view.history, listeners = new Set<LocationListener>();
    const notify = (force = false) => {for (const change of listeners) change(force);};
    const originalPush = history.pushState, originalReplace = history.replaceState;
    const push: History["pushState"] = function (this: History, ...args) {originalPush.apply(this, args); notify();};
    const replace: History["replaceState"] = function (this: History, ...args) {originalReplace.apply(this, args); notify();};
    history.pushState = push;
    history.replaceState = replace;
    const navigate = () => notify();
    view.addEventListener("popstate", navigate, {signal: events.signal});
    view.addEventListener("hashchange", navigate, {signal: events.signal});
    view.addEventListener("pageshow", event => {if (event.persisted) notify(true);}, {signal: events.signal});
    watcher = {listeners, dispose() {
      events.abort();
      try {
        if (view.document === document) {
          if (history.pushState === push) history.pushState = originalPush;
          if (history.replaceState === replace) history.replaceState = originalReplace;
        }
      } catch {}
    }};
    watchers.set(document, watcher);
  }
  const original = watcher;
  original.listeners.add(listener);
  return () => {
    original.listeners.delete(listener);
    if (!original.listeners.size) {original.dispose(); watchers.delete(document);}
  };
}

/** @aiPurpose Own one exact-URL HTML scope. @aiUsage Check current again after every asynchronous operation; dispose never clears a draft. */
export function createPageHtmlScope(document: Document, changed: (provider: ReturnType<typeof createPageHtmlProvider>) => void, ownSurface?: HTMLElement) {
  const view = document.defaultView!;
  let disposed = false;
  let provider = createPageHtmlProvider(document, ownSurface);
  let url = view.location.href;
  function refresh(force = false) {
    if (disposed || (!force && url === view.location.href)) return;
    provider.dispose();
    url = view.location.href;
    provider = createPageHtmlProvider(document, ownSurface);
    changed(provider);
  }
  const unwatch = watchLocation(document, refresh);
  return {
    current() {
      refresh();
      return provider;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      provider.dispose();
      unwatch();
    },
  };
}
