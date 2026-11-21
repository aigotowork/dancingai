import type { DesignBrowserController, DesignBrowserState, DesignBrowserViewState, DesignEvidenceProvider, DesignEvidenceResult } from '../contracts.js';
import { createReaderLayout } from './layouts/reader-layout.js';
import { createReadingBlock } from './reading-block.js';
import { createDesignGraph, type DesignGraphState } from './design-graph.js';
import { createTargetHighlight, findOccurrences, observeElement } from './observation.js';
import { createDesignReader, readDesignMarkers, type DesignPublication, type DesignReader } from '@dancingai/inspection-contracts/design-context';
import { bindWindowListenerRemoval } from '../lifecycle.js';

export interface RetainedDesignCatalog { publication: DesignPublication; resourceBaseUrl: string | null; subjectIds: readonly string[] }

export function createFieldnotesSurface(document: Document, container: Element, mode: 'panel' | 'workspace', provider?: DesignEvidenceProvider, closePanel?: () => void, catalogChanged?: () => void) {
  const layout = createReaderLayout(document, mode);
  const ui = new document.defaultView!.AbortController();
  let disposed = false, controller: DesignBrowserController | null = null, unsubscribe = () => {};
  let detachTarget = () => {}, targetElement: Element | null = null;
  let highlight: ReturnType<typeof createTargetHighlight> | null = null;
  let state: DesignBrowserState | null = null, lastPublication: DesignBrowserState['publication'] = null;
  let lastElement: Element | null = null, lastSignature = '', gap: string | null = null;
  let evidenceEpoch = 0, evidenceAbort: AbortController | null = null, evidenceTimer: ReturnType<typeof setTimeout> | undefined;
  let resourceTrigger: HTMLElement | null = null;
  let revealFrame: number | null = null;
  const ownerWindow = document.defaultView!;
  const requestFrame = (callback: FrameRequestCallback) => ownerWindow.requestAnimationFrame ? ownerWindow.requestAnimationFrame(callback) : ownerWindow.setTimeout(() => callback(0), 0);
  const cancelReveal = () => {
    if (revealFrame !== null) { if (ownerWindow.cancelAnimationFrame) ownerWindow.cancelAnimationFrame(revealFrame); else ownerWindow.clearTimeout(revealFrame); }
    revealFrame = null;
  };
  let retained: RetainedDesignCatalog | null = null, retainedReader: DesignReader | null = null;
  let view: DesignBrowserViewState = { source: 'design', subjectIds: [], catalogReading: null, observation: null, evidence: { status: 'idle', result: null, message: null } };
  const graphState: DesignGraphState = { diagram: 'process', processId: null, stepId: null };
  const text = (tag: string, copy: string, className = 'subject-copy') => { const node = document.createElement(tag); node.className = className; node.textContent = copy; return node; };
  const button = (parent: ParentNode, copy: string, action: () => void, className = 'reader-action') => {
    const node = document.createElement('button'); node.type = 'button'; node.className = className; node.textContent = copy;
    const permanent = parent === layout.actions || parent === layout.sources || parent === layout.canvasActions;
    node.addEventListener('click', () => { if (!disposed) action(); }, permanent ? { signal: ui.signal } : undefined); parent.append(node); return node;
  };
  const invalidateEvidence = () => {
    ++evidenceEpoch; evidenceAbort?.abort(); evidenceAbort = null; clearTimeout(evidenceTimer);
    view = { ...view, evidence: { status: 'idle', result: null, message: null } };
  };
  const reading = () => controller ? state?.catalogSubjectIds.length ? state.catalogReading : state?.reading : view.catalogReading;
  const getPublication = () => state?.publication ?? retained?.publication ?? null;
  const selectedIds = () => reading()?.subjects.length ? reading()!.subjects.map(subject => subject.id) : [...(state?.catalogSubjectIds ?? [])];
  const selectSubjects = (ids: readonly string[]) => {
    if (controller) return controller.selectSubjects(ids);
    if (!retained || !retainedReader || disposed) return null;
    retained = { ...retained, subjectIds: [...ids] };
    layout.subject.value = ids.length === 1 ? ids[0]! : '';
    const manifest = retained.publication.manifest;
    const catalogReading = ids.length ? retainedReader.readSubjects({ projectId: manifest.projectId, revision: manifest.revision, subjectIds: [...ids] }) : null;
    invalidateEvidence(); view = { ...view, subjectIds: [...ids], catalogReading, observation: null };
    renderDirectory(); renderHeader(); requestEvidence(); renderContent(); catalogChanged?.(); return catalogReading;
  };
  const selectSubject = (id: string) => { selectSubjects([id]); layout.directory.classList.remove('is-open'); };
  const snapshot = () => {
    if (disposed) return;
    view = { ...view, observation: observeElement(targetElement) };
    highlight?.show(targetElement);
    if (view.source === 'observation') renderContent();
  };
  // Selection and explicit preview resizing may reveal the target. Ordinary snapshots never scroll it.
  const revealSelected = () => {
    cancelReveal();
    if (mode !== 'workspace' || !targetElement || !controller) return;
    const element = targetElement, admittedController = controller;
    revealFrame = requestFrame(() => {
      revealFrame = requestFrame(() => {
        revealFrame = null;
        if (disposed || controller !== admittedController || targetElement !== element || !element.isConnected) return;
        element.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
        snapshot();
      });
    });
  };
  const targetLabel = () => {
    if (!targetElement) return null;
    const markers = readDesignMarkers(targetElement);
    const bindings = markers.bindingIds.length ? markers.bindingIds : state?.reading?.bindings.map(binding => binding.id) ?? [];
    const identity = bindings.length ? bindings.join(', ') : markers.targets.map(target => `${target.kind}:${target.id}`).join(', ');
    return `${targetElement.localName}${targetElement.id ? `#${targetElement.id}` : ''}${identity ? ` · ${identity}` : ''}`;
  };
  const unavailable = (reason: string): DesignEvidenceResult => ({
    implementation: { status: 'unavailable', source: 'Host implementation provider', reason },
    runtime: { status: 'unavailable', source: 'Existing Runtime provider', reason },
  });
  const requestEvidence = () => {
    if (view.source === 'design' || view.evidence.status !== 'idle') return;
    if (!controller || !provider || !targetElement) {
      view = { ...view, evidence: { status: 'ready', result: unavailable(!targetElement ? '没有选中的实际关联元素。' : '此接入未提供增强数据；设计声明不代表实现或现场状态。'), message: null } };
      return;
    }
    const admittedController = controller, admittedElement = targetElement, epoch = ++evidenceEpoch;
    const admittedSubjectIds = [...view.subjectIds], admittedContext = admittedController.getState().context;
    const ownedAbort = new AbortController(); evidenceAbort = ownedAbort;
    view = { ...view, evidence: { status: 'loading', result: null, message: null } };
    evidenceTimer = setTimeout(() => {
      if (epoch !== evidenceEpoch || disposed) return;
      ++evidenceEpoch; ownedAbort.abort(); view = { ...view, evidence: { status: 'error', result: null, message: '增强资料读取超时。' } }; renderContent();
    }, 10000);
    void Promise.resolve().then(() => {
      if (ownedAbort.signal.aborted) throw new Error('Evidence request superseded.');
      return provider({ document: admittedController.document, element: admittedElement, context: admittedContext, subjectIds: admittedSubjectIds, signal: ownedAbort.signal });
    }).then(result => {
      if (epoch !== evidenceEpoch || disposed || controller !== admittedController || !admittedElement.isConnected) return;
      clearTimeout(evidenceTimer); view = { ...view, evidence: { status: 'ready', result, message: null } }; renderContent();
    }, error => {
      if (epoch !== evidenceEpoch || disposed) return;
      clearTimeout(evidenceTimer); view = { ...view, evidence: { status: 'error', result: null, message: error instanceof Error ? error.message : '增强资料不可用。' } }; renderContent();
    });
  };
  const json = (value: unknown) => { try { return JSON.stringify(value, null, 2) ?? '未提供'; } catch { return '提供的数据无法展示为 JSON；原始值保留在 getViewState()。'; } };
  const nativeDetails = (title: string, value: unknown) => {
    const details = document.createElement('details'); details.className = 'subject-details native-details';
    details.append(text('summary', title, ''), text('pre', json(value), 'native-json')); return details;
  };
  const facts = (entries: readonly { label: string; value: string | number | boolean | null }[]) => {
    const list = document.createElement('dl'); list.className = 'source-facts';
    for (const entry of entries) list.append(text('dt', entry.label, ''), text('dd', String(entry.value), ''));
    return list;
  };
  const renderLane = (kind: 'implementation' | 'runtime') => {
    const lane = view.evidence.result?.[kind];
    const section = document.createElement('section'); section.className = 'source-availability';
    const status = lane ? lane.status === 'available' ? '可用' : '不可用' : view.evidence.status === 'loading' ? '读取中' : '未提供';
    section.append(text('h2', `${kind === 'implementation' ? '真实实现来源' : '真实 Runtime 读取'} · ${status}`, 'subject-title'));
    if (!lane) section.append(text('p', view.evidence.message ?? (view.evidence.status === 'loading' ? '正在读取提供方资料…' : '未提供增强资料。'), 'source-note'));
    else {
      section.append(text('p', lane.source, 'subject-context'));
      if (lane.status === 'unavailable') section.append(text('p', lane.reason, 'source-note'));
      else if (lane.facts?.length) section.append(facts(lane.facts));
    }
    return section;
  };
  function renderContent() {
    if (disposed) return;
    const result = reading() ?? null;
    const fragment = document.createDocumentFragment();
    if (view.source === 'design') {
      const graph = result ? createDesignGraph(document, result, graphState, selectSubject, id => {
          const scenario = [...layout.content.querySelectorAll<HTMLDetailsElement>('[data-scenario]')].find(node => node.getAttribute('data-scenario') === id);
          if (scenario) { scenario.open = true; scenario.scrollIntoView?.({ block: 'nearest' }); }
        }) : null;
      fragment.append(createReadingBlock(document, result, state?.resourceBaseUrl ?? retained?.resourceBaseUrl ?? null, (title, url, trigger) => openResource(title, url, trigger), graph));
      if (result) fragment.append(nativeDetails('原生设计读取', result));
    } else {
      if (view.source === 'implementation') {
        fragment.append(renderLane('implementation'));
        fragment.append(facts([
          { label: '实际选中', value: targetLabel() ?? '无 DOM 关联' },
          { label: 'Document', value: state?.context?.documentId ?? '未提供文档身份' },
          { label: '声明绑定', value: result?.bindings.map(binding => `${binding.id} → ${binding.target.kind}:${binding.target.id}`).join(' / ') || '无页面绑定' },
        ]));
        if (controller) for (const element of findOccurrences(controller, view.subjectIds)) {
          const markers = readDesignMarkers(element);
          button(fragment, `${element.localName}${element.id ? ` #${element.id}` : ''}${markers.bindingIds.length ? ` · ${markers.bindingIds.join(', ')}` : ''} · 实际关联位置`, () => { controller?.selectSubjects([]); controller?.inspect(element); });
        }
        const lane = view.evidence.result?.implementation;
        if (lane?.status === 'available') fragment.append(nativeDetails('原生实现数据', lane.value));
        fragment.append(nativeDetails('原生声明身份与绑定', { subjects: view.subjectIds, context: state?.context ?? null, bindings: result?.bindings ?? [] }));
      } else {
        fragment.append(renderLane('runtime'));
        const observation = view.observation;
        if (observation) {
          const { rect, viewport, computedStyle } = observation;
          fragment.append(facts([
            { label: 'DOM 快照', value: targetLabel() },
            { label: '布局 px', value: `${rect.width.toFixed(1)} × ${rect.height.toFixed(1)} · x ${rect.x.toFixed(1)} / y ${rect.y.toFixed(1)}` },
            { label: '目标视口', value: `${viewport.width} × ${viewport.height} · DPR ${viewport.dpr}` },
            { label: '样式', value: `${computedStyle.display} · ${computedStyle.fontSize} · ${computedStyle.color}` },
            { label: '采样时间', value: observation.capturedAt },
          ]));
          fragment.append(nativeDetails('完整 DOM 观察快照', observation));
        } else fragment.append(text('p', '没有选中的实际关联元素；目录知识不代表 DOM 观察。', 'reader-empty'));
        const lane = view.evidence.result?.runtime;
        if (lane?.status === 'available') fragment.append(nativeDetails('原生 Runtime 数据', lane.value));
      }
      button(fragment, '刷新观察与来源', () => { invalidateEvidence(); snapshot(); requestEvidence(); renderContent(); });
    }
    layout.content.replaceChildren(fragment);
  }
  const closeResource = () => {
    if (layout.dialog.open) { if (typeof layout.dialog.close === 'function') layout.dialog.close(); else layout.dialog.removeAttribute('open'); }
    layout.dialog.replaceChildren(); const trigger = resourceTrigger; resourceTrigger = null; if (trigger?.isConnected) trigger.focus();
  };
  function openResource(title: string, url: string, trigger: HTMLElement) {
    closeResource(); resourceTrigger = trigger;
    const header = document.createElement('header'); header.className = 'resource-header'; header.append(text('strong', title));
    const external = document.createElement('a'); external.href = url; external.target = '_blank'; external.rel = 'noopener noreferrer'; external.textContent = '新窗口打开'; header.append(external);
    button(header, '关闭资源', closeResource);
    const frame = document.createElement('iframe'); frame.className = 'resource-frame'; frame.title = title; frame.setAttribute('sandbox', ''); frame.src = url;
    layout.dialog.replaceChildren(header, frame);
    if (typeof layout.dialog.showModal === 'function') layout.dialog.showModal(); else layout.dialog.setAttribute('open', '');
  }
  layout.dialog.addEventListener('cancel', event => { event.preventDefault(); closeResource(); }, { signal: ui.signal });
  layout.dialog.addEventListener('close', () => { if (resourceTrigger) closeResource(); }, { signal: ui.signal });
  const tabNodes = (['design', 'implementation', 'observation'] as const).map((source, index) => {
    const node = button(layout.sources, `${String(index + 1).padStart(2, '0')} ${['设计', '实现', '现场'][index]}`, () => chooseSource(source), 'source-tab');
    node.setAttribute('role', 'tab'); node.dataset.source = source; node.id = `source-${source}`; return node;
  });
  function chooseSource(source: DesignBrowserViewState['source']) {
    invalidateEvidence(); view = { ...view, source }; snapshot(); requestEvidence(); renderHeader(); renderContent();
  }
  layout.sources.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault(); const index = tabNodes.findIndex(node => node.dataset.source === view.source);
    const next = (index + (event.key === 'ArrowRight' ? 1 : 2)) % 3; tabNodes[next]!.click(); tabNodes[next]!.focus();
  }, { signal: ui.signal });
  const menu = button(layout.actions, '目录', () => { layout.directory.classList.toggle('is-open'); menu.setAttribute('aria-expanded', String(layout.directory.classList.contains('is-open'))); }, 'reader-action directory-toggle');
  const pick = button(layout.actions, 'Pick', () => { controller?.selectSubjects([]); controller?.setPicking(!controller.getState().picking); });
  const reload = button(layout.actions, '↻', () => { void controller?.refresh(); });
  reload.setAttribute('aria-label', 'Reload'); reload.title = 'Reload';
  const close = button(layout.actions, mode === 'panel' ? 'Close' : '退出设计', () => {
    if (mode === 'panel') { if (closePanel) closePanel(); else dispose(); }
    else { layout.workspace.classList.toggle('is-reading-only'); close.textContent = layout.workspace.classList.contains('is-reading-only') ? '进入设计' : '退出设计'; controller?.setPicking(false); revealSelected(); }
  });
  const expand = button(layout.canvasActions, '展开预览', () => {
    const expanded = layout.workspace.classList.toggle('preview-expanded');
    expand.textContent = expanded ? '收起预览' : '展开预览'; expand.setAttribute('aria-expanded', String(expanded)); revealSelected();
  });
  expand.setAttribute('aria-expanded', 'false');
  button(layout.canvasActions, '刷新页面', () => { const frame = layout.host.querySelector('iframe'); if (frame) frame.src = frame.src; });
  layout.subject.addEventListener('change', () => { selectSubjects(layout.subject.value ? [layout.subject.value] : []); }, { signal: ui.signal });
  layout.search.addEventListener('input', renderDirectory, { signal: ui.signal });
  function renderDirectory() {
    const query = layout.search.value.toLowerCase(); layout.directoryList.replaceChildren();
    for (const subject of getPublication()?.manifest.subjects ?? []) {
      if (query && !`${subject.id} ${subject.title}`.toLowerCase().includes(query)) continue;
      const node = button(layout.directoryList, '', () => selectSubject(subject.id), 'subject-item');
      node.dataset.subject = subject.id; node.setAttribute('aria-current', String(view.subjectIds.includes(subject.id)));
      node.append(text('span', subject.kind.slice(0, 1).toUpperCase(), 'subject-kind'), text('span', subject.title, ''));
    }
  }
  function renderHeader() {
    const result = reading();
    layout.title.textContent = result?.subjects.map(subject => subject.title).join(' / ') || (view.subjectIds.length ? '设计资料不可用' : '页面对象');
    const physical = targetLabel();
    layout.subjectId.textContent = `${view.subjectIds.join(' · ') || '尚未关联设计对象'}${physical ? ` / ${physical}` : ''}`;
    const catalog = !!state?.catalogSubjectIds.length || (!controller && !!retained);
    layout.status.textContent = state?.failure?.message ?? (!catalog ? gap ?? state?.associationFailure?.message : null) ?? `${catalog ? 'Authored catalog' : 'Page association'} · ${result?.status ?? state?.status ?? 'unavailable'}${!controller && gap ? ' · Document unavailable' : ''}`;
    layout.project.textContent = `${getPublication()?.manifest.projectId ?? 'FIELDNOTES'} / ${getPublication()?.manifest.revision ?? '设计档案台'}`;
    layout.address.textContent = controller?.document.URL ?? 'Document unavailable';
    layout.footStatus.textContent = `${view.source} · ${physical ?? (view.subjectIds.join(', ') || '无关联')} · ${result?.status ?? 'unavailable'}`;
    layout.footStatus.title = layout.footStatus.textContent;
    layout.footDetail.textContent = `FIELDNOTES / ${getPublication()?.manifest.revision ?? '—'}`;
    pick.disabled = !controller; pick.setAttribute('aria-pressed', String(state?.picking ?? false)); reload.disabled = !controller || state?.status === 'loading';
    tabNodes.forEach(node => { const active = node.dataset.source === view.source; node.setAttribute('aria-selected', String(active)); node.tabIndex = active ? 0 : -1; });
    layout.content.setAttribute('aria-labelledby', `source-${view.source}`);
  }
  function bindObservation(element: Element | null) {
    detachTarget(); highlight?.dispose(); highlight = null; targetElement = element;
    if (!controller) { detachTarget = () => {}; return; }
    const targetDocument = controller.document, targetWindow = targetDocument.defaultView!;
    const removeWindowListener = bindWindowListenerRemoval(targetWindow);
    highlight = createTargetHighlight(targetDocument);
    const observer = new targetWindow.MutationObserver(snapshot);
    if (element?.isConnected) observer.observe(element, { attributes: true, childList: true, characterData: true, subtree: true });
    targetDocument.addEventListener('input', snapshot, true); targetDocument.addEventListener('change', snapshot, true);
    targetWindow.addEventListener('resize', snapshot); targetWindow.addEventListener('scroll', snapshot, true);
    detachTarget = () => { observer.disconnect(); targetDocument.removeEventListener('input', snapshot, true); targetDocument.removeEventListener('change', snapshot, true); removeWindowListener('resize', snapshot); removeWindowListener('scroll', snapshot, true); };
  }
  function update(next: DesignBrowserState) {
    state = next;
    if (next.status === 'disposed') { if (mode === 'panel') dispose(); else connect(null, '目标 Document 已释放。'); return; }
    const ids = selectedIds();
    const association = next.catalogSubjectIds.length ? next.reading?.subjects.some(subject => ids.includes(subject.id)) : true;
    const element = association ? next.selection : null;
    const physicalChanged = element !== lastElement;
    const signature = `${next.loadId}/${next.status}/${reading()?.status}/${ids.join(' ')}/${next.catalogSubjectIds.length > 0}`;
    const changed = signature !== lastSignature || element !== lastElement;
    view = { ...view, subjectIds: ids, catalogReading: next.catalogReading };
    if (changed) { lastSignature = signature; lastElement = element; invalidateEvidence(); bindObservation(element); view = { ...view, observation: observeElement(element) }; }
    if (lastPublication !== next.publication) {
      lastPublication = next.publication;
      const options = [document.createElement('option')]; options[0]!.textContent = 'Current page / element'; options[0]!.value = '';
      for (const subject of next.publication?.manifest.subjects ?? []) { const option = document.createElement('option'); option.value = subject.id; option.textContent = `${subject.kind} · ${subject.title}`; options.push(option); }
      layout.subject.replaceChildren(...options);
    }
    if (!layout.subject.options.length) { const option = document.createElement('option'); option.value = ''; option.textContent = 'Current page / element'; layout.subject.append(option); }
    layout.subject.value = next.catalogSubjectIds.length === 1 ? next.catalogSubjectIds[0]! : '';
    renderDirectory(); renderHeader(); highlight?.show(element); requestEvidence(); if (changed) renderContent();
    if (physicalChanged) revealSelected();
  }
  function connect(next: DesignBrowserController | null, message: string | null = null, catalog?: RetainedDesignCatalog | null) {
    cancelReveal();
    unsubscribe(); unsubscribe = () => {}; detachTarget(); highlight?.dispose(); highlight = null; invalidateEvidence();
    controller = next; state = null; gap = message; lastSignature = ''; lastElement = null; lastPublication = null; targetElement = null;
    retained = catalog ?? null; retainedReader = retained ? createDesignReader(retained.publication) : null;
    view = { ...view, subjectIds: [], catalogReading: null, observation: null };
    if (next) unsubscribe = next.subscribe(update);
    else {
      layout.subject.replaceChildren();
      const page = document.createElement('option'); page.value = ''; page.textContent = 'Authored catalog'; layout.subject.append(page);
      for (const subject of retained?.publication.manifest.subjects ?? []) { const option = document.createElement('option'); option.value = subject.id; option.textContent = `${subject.kind} · ${subject.title}`; layout.subject.append(option); }
      if (retained) selectSubjects(retained.subjectIds); else { renderDirectory(); renderHeader(); renderContent(); }
    }
  }
  function dispose(preserveFrame = false) {
    if (disposed) return;
    cancelReveal();
    disposed = true; unsubscribe(); detachTarget(); highlight?.dispose(); invalidateEvidence(); closeResource(); ui.abort(); controller?.setPicking(false); controller = null;
    state = null; retained = null; retainedReader = null; view = { ...view, subjectIds: [], catalogReading: null, observation: null };
    if (preserveFrame) { layout.host.removeAttribute('data-inspection-design-tool'); layout.host.removeAttribute('data-mode'); layout.shadow.replaceChildren(layout.slot); }
    else layout.host.remove();
  }
  container.append(layout.host); renderHeader(); renderContent();
  return { element: layout.host, connect, getPublication, selectSubjects, getViewState: () => view, dispose };
}
