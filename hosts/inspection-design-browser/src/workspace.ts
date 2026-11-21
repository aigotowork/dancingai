import { installDesignBrowser } from './controller.js';
import type { DesignBrowserController, DesignDocumentWorkspace, DesignDocumentWorkspaceOptions, DesignDocumentWorkspaceState } from './contracts.js';
import { createFieldnotesSurface, type RetainedDesignCatalog } from './shell/surface.js';
import { createDesignReader } from '@dancingai/inspection-contracts/design-context';
import { loadPublicationSource } from './loading.js';
import { bindWindowListenerRemoval } from './lifecycle.js';

/** Outer publication admission survives the target; no Page/Runtime frame protocol is created. */
export function mountDesignDocumentWorkspace(options: DesignDocumentWorkspaceOptions): DesignDocumentWorkspace {
  const { container, frame } = options;
  const document = container.ownerDocument;
  if (!container.isConnected || frame.ownerDocument !== document) throw new Error('Workspace and iframe must share a connected shell Document.');
  const key = Symbol.for('harness.inspection-design-browser.workspace.v1');
  const frameOwner = frame as HTMLIFrameElement & { [key]?: DesignDocumentWorkspace };
  if (frameOwner[key]) return frameOwner[key];
  let disposed = false, transitioning = false, owned = false, generation = 0, loadEpoch = 0;
  let target: DesignBrowserController | null = null, catalog: RetainedDesignCatalog | null = null;
  let retainedSubjects: readonly string[] = [], targetUnsubscribe = () => {}, detachPage = () => {};
  let sourceAbort: AbortController | null = null;
  let state: Omit<DesignDocumentWorkspaceState, 'publication' | 'catalogReading'> = { status: 'loading', controller: null, message: '正在读取设计资料与业务 Document。' };
  const listeners = new Set<(state: DesignDocumentWorkspaceState) => void>();
  const surface = createFieldnotesSurface(document, container, 'workspace', options.evidenceProvider, undefined, () => {
    if (!transitioning && !disposed) { retainedSubjects = [...surface.getViewState().subjectIds]; publish({ ...state }); }
  });
  const getState = (): DesignDocumentWorkspaceState => ({ ...state, publication: surface.getPublication(), catalogReading: surface.getViewState().catalogReading });
  let ready = Promise.resolve(getState());
  const publish = (next: typeof state) => {
    state = next;
    for (const listener of [...listeners]) { try { listener(getState()); } catch (error) { globalThis.reportError?.(error); } }
  };
  const retained = () => catalog ? { ...catalog, subjectIds: retainedSubjects } : null;
  const release = (message: string) => {
    ++generation; transitioning = true;
    if (target) {
      const current = target.getState();
      retainedSubjects = current.catalogSubjectIds.length ? current.catalogSubjectIds : current.reading?.subjects.map(subject => subject.id) ?? retainedSubjects;
    }
    surface.connect(null, message, retained()); targetUnsubscribe(); targetUnsubscribe = () => {}; detachPage(); detachPage = () => {};
    target?.setPicking(false); if (owned) target?.dispose(); target = null; owned = false; transitioning = false;
  };
  const accessibleDocument = (): Document | null => {
    try {
      const targetDocument = frame.contentDocument;
      return frame.isConnected && targetDocument?.defaultView?.document === targetDocument ? targetDocument : null;
    } catch { return null; }
  };
  const bind = async (replacePublication = false) => {
    if (disposed) return;
    const targetDocument = accessibleDocument();
    if (!targetDocument) {
      release('目标不可用：iframe 已移除或不允许同源 Document 访问。');
      publish({ status: 'unavailable', controller: null, message: 'Cross-origin or unavailable Document; authored catalog remains independent.' }); return;
    }
    if (!catalog) {
      release('正在加载设计资料，业务页面仍可独立操作。'); publish({ status: 'loading', controller: null, message: 'Publication admission pending.' }); return;
    }
    if (target?.document === targetDocument && target.getState().status !== 'disposed') {
      if (replacePublication) await target.update({ source: { kind: 'inline', publication: catalog.publication, ...(catalog.resourceBaseUrl ? { resourceBaseUrl: catalog.resourceBaseUrl } : {}) } });
      return;
    }
    release('正在接入业务 Document。');
    const epoch = generation, window = targetDocument.defaultView!;
    const existing = (window as unknown as Record<symbol, DesignBrowserController | undefined>)[Symbol.for('harness.inspection-design-browser.v1')];
    owned = !(existing?.document === targetDocument && existing.getState().status !== 'disposed');
    const source = { kind: 'inline' as const, publication: catalog.publication, ...(catalog.resourceBaseUrl ? { resourceBaseUrl: catalog.resourceBaseUrl } : {}) };
    try { target = installDesignBrowser({ ...options.browser, document: targetDocument, source }); }
    catch (error) { surface.connect(null, '目标上下文不可用。', retained()); publish({ status: 'unavailable', controller: null, message: error instanceof Error ? error.message : 'Target context unavailable.' }); return; }
    const current = target;
    const onHide = () => {
      if (disposed || target !== current) return;
      release('业务 Document 正在导航。'); publish({ status: 'loading', controller: null, message: 'Document navigation in progress.' });
    };
    const removeWindowListener = bindWindowListenerRemoval(window);
    window.addEventListener('pagehide', onHide); detachPage = () => removeWindowListener('pagehide', onHide);
    surface.connect(current); publish({ status: 'loading', controller: current, message: null });
    targetUnsubscribe = current.subscribe(snapshot => {
      if (disposed || target !== current || epoch !== generation) return;
      if (snapshot.status === 'disposed') {
        surface.connect(null, '目标读取器已释放。', retained()); publish({ status: 'unavailable', controller: null, message: 'Target controller disposed.' });
      } else publish({ status: snapshot.status === 'loading' || snapshot.status === 'idle' ? 'loading' : 'ready', controller: current, message: snapshot.failure?.message ?? null });
    });
    if (!owned && options.browser?.source) await current.update({ source }); else await current.ready;
    if (!disposed && target === current && epoch === generation && retainedSubjects.length) current.selectSubjects(retainedSubjects);
  };
  const loadPublication = (): Promise<DesignDocumentWorkspaceState> => {
    const epoch = ++loadEpoch; sourceAbort?.abort(); const abort = new AbortController(); sourceAbort = abort;
    let timer: ReturnType<typeof setTimeout> | undefined, removeAbort = () => {};
    const cancelled = new Promise<never>((_resolve, reject) => {
      const cancel = () => reject(new Error('Publication loading cancelled or timed out.'));
      abort.signal.addEventListener('abort', cancel, { once: true }); removeAbort = () => abort.signal.removeEventListener('abort', cancel);
      timer = setTimeout(() => abort.abort(), options.browser?.timeoutMs ?? 15000);
    });
    const fetcher = options.browser?.fetch ?? document.defaultView!.fetch?.bind(document.defaultView) ?? globalThis.fetch;
    return (async () => {
      try {
        const loaded = await Promise.race([loadPublicationSource(document, options.browser?.source, abort.signal, fetcher), cancelled]);
        if (disposed || epoch !== loadEpoch) return getState();
        const reader = createDesignReader(loaded.publication);
        if (reader.validation.status !== 'valid') throw new Error('设计目录资料未通过原生验证。');
        catalog = { publication: reader.validation.value, resourceBaseUrl: loaded.resourceBaseUrl, subjectIds: retainedSubjects };
        await bind(true);
      } catch (error) {
        if (!disposed && epoch === loadEpoch) { release('设计资料不可用。'); publish({ status: 'unavailable', controller: null, message: error instanceof Error ? error.message : 'Publication unavailable.' }); }
      } finally { clearTimeout(timer); removeAbort(); }
      return getState();
    })();
  };
  const onLoad = () => { void bind(); };
  frame.addEventListener('load', onLoad);
  let connected = frame.isConnected;
  const observer = new document.defaultView!.MutationObserver(records => {
    if (disposed) return;
    if (!frame.isConnected) { connected = false; void bind(); return; }
    if (!connected) { connected = true; void bind(); return; }
    if (records.some(record => record.target === frame && record.type === 'attributes')) {
      release('业务 iframe 已更换地址。'); publish({ status: 'loading', controller: null, message: 'Target location changed.' });
    }
  });
  observer.observe(frame, { attributes: true, attributeFilter: ['src', 'srcdoc', 'sandbox'] });
  observer.observe(document, { childList: true, subtree: true });
  frame.slot = 'document'; surface.element.append(frame);
  const workspace: DesignDocumentWorkspace = {
    element: surface.element, frame, getState, getViewState: surface.getViewState,
    get ready() { return ready; },
    selectSubjects(subjectIds) { retainedSubjects = [...subjectIds]; return surface.selectSubjects(subjectIds); },
    subscribe(listener) { if (!disposed) listeners.add(listener); listener(getState()); return () => { listeners.delete(listener); }; },
    refresh() { if (!disposed) { ready = loadPublication(); } },
    dispose() {
      if (disposed) return; disposed = true; ++loadEpoch; sourceAbort?.abort(); sourceAbort = null;
      frame.removeEventListener('load', onLoad); observer.disconnect(); release('工作区已关闭。'); surface.dispose(true); catalog = null;
      if (frameOwner[key] === workspace) delete frameOwner[key];
      publish({ status: 'disposed', controller: null, message: null }); listeners.clear();
    },
  };
  frameOwner[key] = workspace; ready = loadPublication(); return workspace;
}
