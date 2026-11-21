import { createDesignReader, readDesignMarkers } from '@dancingai/inspection-contracts/design-context';
import type { DesignDocumentContext, DesignReader } from '@dancingai/inspection-contracts/design-context';
import type { DesignBrowserController, DesignBrowserOptions, DesignBrowserState } from './contracts.js';
import { DesignLoadError, loadPublicationSource } from './loading.js';
import { bindWindowListenerRemoval, isRetiredWindowAccess } from './lifecycle.js';

const installationKey = Symbol.for('harness.inspection-design-browser.v1');
const markerNames = [
  'data-design-id', 'data-design-binding', 'data-design-page', 'data-design-region',
  'data-design-definition', 'data-design-use-site', 'data-design-instance',
  'data-design-project', 'data-design-revision', 'data-design-document',
];
type HostWindow = Window & typeof globalThis & { [installationKey]?: DesignBrowserController };

export function installDesignBrowser(initial: DesignBrowserOptions = {}): DesignBrowserController {
  const document = initial.document ?? globalThis.document;
  const window = document?.defaultView as HostWindow | null;
  if (!document || !window) throw new Error('A live browser Document is required.');
  const removeWindowListener = bindWindowListenerRemoval(window);
  const existing = window[installationKey];
  if (existing && existing.document === document && existing.getState().status !== 'disposed') return existing;
  if (initial.contextRoot && initial.contextRoot.ownerDocument !== document) throw new Error('Context root belongs to another Document.');

  let options = { ...initial };
  let reader: DesignReader | null = null;
  let epoch = 0;
  let abort: AbortController | null = null;
  let state: DesignBrowserState = Object.freeze({
    status: 'idle', loadId: 0, picking: false, publication: null, resourceBaseUrl: null, validation: null,
    context: null, reading: null, selection: null, catalogSubjectIds: [], catalogReading: null, failure: null, associationFailure: null,
  });
  let ready = Promise.resolve(state);
  const listeners = new Set<(state: DesignBrowserState) => void>();
  const publish = (patch: Partial<DesignBrowserState>) => {
    state = Object.freeze({ ...state, ...patch });
    for (const listener of [...listeners]) {
      try { listener(state); } catch (error) { globalThis.reportError?.(error); }
    }
  };
  const contextRoot = () => options.contextRoot ?? document.documentElement;
  const readContext = (): DesignDocumentContext | null => {
    if (options.context) return { ...options.context };
    const root = contextRoot();
    if (!root?.isConnected) return null;
    const projectId = root.getAttribute('data-design-project');
    const revision = root?.getAttribute('data-design-revision');
    const documentId = root?.getAttribute('data-design-document');
    const pageId = root?.getAttribute('data-design-page');
    return projectId && revision && documentId ? { projectId, revision, documentId, ...(pageId ? { pageId } : {}) } : null;
  };
  const reassociate = () => {
    if (state.status === 'disposed' || !reader || reader.validation.status !== 'valid') return;
    const context = readContext();
    const selection = state.selection?.isConnected ? state.selection : contextRoot();
    const manifest = reader.validation.value.manifest;
    const catalogReading = state.catalogSubjectIds.length ? reader.readSubjects({ projectId: manifest.projectId, revision: manifest.revision, subjectIds: [...state.catalogSubjectIds] }) : null;
    if (!context) {
      publish({ status: 'ready', context: null, selection, reading: null, catalogReading, failure: null, associationFailure: { code: 'missing-context', message: 'Page association needs design project, revision and document metadata, or an explicit context.' } });
      return;
    }
    const markers = selection ? readDesignMarkers(selection) : { subjectIds: [], bindingIds: [], targets: [] };
    publish({ status: 'ready', context, selection, reading: reader.read({ context, ...markers }), catalogReading, failure: null, associationFailure: null });
  };
  const isToolEvent = (event: Event) => event.composedPath().some(node =>
    node && typeof (node as Element).hasAttribute === 'function' && (node as Element).hasAttribute('data-inspection-design-tool'));
  const onPick = (event: MouseEvent) => {
    if (!state.picking || isToolEvent(event)) return;
    const elements = event.composedPath().filter((node): node is Element =>
      !!node && typeof (node as Element).getAttribute === 'function');
    const element = elements.find(node => markerNames.slice(0, 7).some(name => node.hasAttribute(name))) ?? elements[0];
    if (!element || element.ownerDocument !== document) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    controller.setPicking(false);
    controller.inspect(element);
  };
  const onEscape = (event: KeyboardEvent) => {
    if (!state.picking || event.key !== 'Escape' || isToolEvent(event)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    controller.setPicking(false);
  };
  const observeNavigation = () => reassociate();
  const observer = new window.MutationObserver(records => {
    if (state.status === 'disposed') return;
    const affectsAssociation = records.some(record => record.type === 'attributes' ||
      [...record.addedNodes, ...record.removedNodes].some(node =>
        !(node.nodeType === 1 && (node as Element).hasAttribute('data-inspection-design-tool'))));
    if (affectsAssociation) reassociate();
  });
  observer.observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: markerNames });
  window.addEventListener('popstate', observeNavigation);
  window.addEventListener('hashchange', observeNavigation);

  const controller: DesignBrowserController = {
    document,
    get ready() { return ready; },
    getState: () => state,
    subscribe(listener) {
      if (state.status !== 'disposed') listeners.add(listener);
      listener(state);
      return () => { listeners.delete(listener); };
    },
    update(next) {
      if (state.status === 'disposed') return Promise.resolve(state);
      if (next.contextRoot && next.contextRoot.ownerDocument !== document) return Promise.reject(new Error('Context root belongs to another Document.'));
      options = { ...options, ...next };
      const admittedOptions = options;
      const loadId = ++epoch;
      abort?.abort();
      const ownedAbort = new AbortController();
      abort = ownedAbort;
      reader = null;
      const timeoutMs = Number.isFinite(admittedOptions.timeoutMs) && (admittedOptions.timeoutMs ?? 0) > 0 ? admittedOptions.timeoutMs! : 15000;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let releaseCancellation = () => {};
      const cancellation = new Promise<never>((_resolve, reject) => {
        const cancel = () => reject(new Error('Load superseded or disposed.'));
        releaseCancellation = () => ownedAbort.signal.removeEventListener('abort', cancel);
        ownedAbort.signal.addEventListener('abort', cancel, { once: true });
        timer = setTimeout(() => {
          reject(new DesignLoadError('load-failed', 'Design publication request timed out.'));
          ownedAbort.abort();
        }, timeoutMs);
      });
      const fetcher = admittedOptions.fetch ?? window.fetch?.bind(window) ?? globalThis.fetch;
      const operation = (async () => {
        try {
          const input = await Promise.race([loadPublicationSource(document, admittedOptions.source, ownedAbort.signal, fetcher), cancellation]);
          if (loadId !== epoch || state.status === 'disposed') return state;
          reader = createDesignReader(input.publication);
          if (reader.validation.status !== 'valid') {
            const issues = reader.validation.status === 'invalid' ? reader.validation.issues : [];
            publish({ status: 'error', validation: reader.validation.status === 'invalid' ? reader.validation : null, failure: { code: 'invalid-publication', message: 'The design publication failed canonical validation.', issues } });
          } else {
            publish({ publication: reader.validation.value, resourceBaseUrl: input.resourceBaseUrl, validation: reader.validation });
            reassociate();
          }
        } catch (error) {
          if (loadId === epoch && state.status !== 'disposed') {
            publish({ status: 'error', failure: {
              code: ownedAbort.signal.aborted ? 'timeout' : error instanceof DesignLoadError ? error.code : 'load-failed',
              message: error instanceof Error ? error.message : 'Unable to load the design publication.',
            } });
          }
        } finally {
          clearTimeout(timer);
          releaseCancellation();
        }
        return state;
      })();
      ready = operation;
      // Subscribers may update/dispose synchronously. Publish only after this load owns
      // its complete cancellation/promise resources, and return this admitted operation.
      publish({ status: 'loading', loadId, publication: null, resourceBaseUrl: null, validation: null, context: null, reading: null, catalogReading: null, failure: null, associationFailure: null });
      return operation;
    },
    refresh() { return controller.update({}); },
    inspect(element) {
      if (state.status === 'disposed') return null;
      if (element && (element.ownerDocument !== document || !element.isConnected)) throw new Error('Selection must be connected to the installed Document.');
      publish({ selection: element });
      reassociate();
      return state.reading;
    },
    selectSubjects(subjectIds) {
      if (state.status === 'disposed') return null;
      publish({ catalogSubjectIds: Object.freeze([...subjectIds]), catalogReading: null });
      reassociate();
      return state.catalogReading;
    },
    setPicking(active) {
      if (state.status === 'disposed' || state.picking === active) return;
      if (active) {
        window.addEventListener('click', onPick, true);
        window.addEventListener('keydown', onEscape, true);
      } else {
        removeWindowListener('click', onPick, true);
        removeWindowListener('keydown', onEscape, true);
      }
      publish({ picking: active });
    },
    dispose() {
      if (state.status === 'disposed') return;
      controller.setPicking(false);
      ++epoch;
      abort?.abort();
      abort = null;
      observer.disconnect();
      removeWindowListener('popstate', observeNavigation);
      removeWindowListener('hashchange', observeNavigation);
      reader = null;
      try { if (window[installationKey] === controller) delete window[installationKey]; }
      catch (error) { if (!isRetiredWindowAccess(error)) throw error; }
      publish({ status: 'disposed', publication: null, resourceBaseUrl: null, validation: null, reading: null, selection: null, context: null, catalogSubjectIds: [], catalogReading: null, failure: null, associationFailure: null });
      listeners.clear();
    },
  };
  window[installationKey] = controller;
  void controller.update({});
  return controller;
}
