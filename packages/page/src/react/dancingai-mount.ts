/** @aiPurpose Compose the full plugin-supplied Runtime, canonical feedback Client and original Page UI under one component lease. */
import type {InstalledDebugToolsInstance, ClientPageHostLease} from '@dancingai/inspection/client';
import {discoverFeedbackService, openFeedbackClient} from '@dancingai/api/feedback';
import {createContextClient} from '@dancingai/api/context';
import {createContextRetention} from '../service-feedback/context-retention.js';
import {createMaterialUploader} from '../service-feedback/materials.js';
import {mountInspectionPage, type InspectionPageMount} from '../runtime.js';

interface ComponentRuntimeSource {
  endpoint: string;
  serverUrl: string;
  inspectionClientUrl: string;
  acquire(): {runtime: InstalledDebugToolsInstance; release(): void};
}

/** @aiPurpose Mount a complete Runtime feedback workspace without exposing host assembly to consumers. @aiUsage Pair with dancingAI() in Vite; dispose ends pending admission, Page and the borrowed Runtime lease. */
export function mountDancingAI(options: {endpoint?: string; document?: Document; frames?: false | import('../frames/protocol.js').InspectionFrameOptions; development?: {parent: HTMLElement; initialTask?: 'feedback' | 'runtime' | 'html' | 'css'}} = {}) {
  const document = options.document ?? globalThis.document;
  const source = Reflect.get(document.defaultView!, Symbol.for('@dancingai/component-runtime/v1')) as ComponentRuntimeSource | undefined;
  if (!source) throw Error('完整 DancingAI Runtime 未安装；请在 Vite plugins 中添加 dancingAI()，构建需配置 includeInBuild: true。');
  if (options.endpoint && new URL(options.endpoint).href !== source.endpoint) throw Error('DancingAI 组件和 Vite 插件必须使用同一个 endpoint。');
  if (options.development && options.development.parent.ownerDocument !== document) throw new TypeError('Development parent must belong to the current Document.');
  const borrowed = source.acquire(), lifetime = new AbortController();
  const listeners = new Set<() => void>();
  let resetSubject: ((task: 'feedback' | 'runtime' | 'html' | 'css') => Promise<void>) | undefined, sceneGeneration = 0;
  let page: InspectionPageMount | undefined, subject: InspectionPageMount | undefined, host: ClientPageHostLease | undefined, disposed = false;
  const current = () => !disposed && !lifetime.signal.aborted && document.defaultView?.document === document;
  const parent = document.createElement('div'); document.body.append(parent);
  const ready = (async () => {
    await borrowed.runtime.ready;
    const address = {endpoint: source.endpoint, signal: lifetime.signal};
    const discovery = await discoverFeedbackService(address);
    const client = await openFeedbackClient({...address, serverId: discovery.server.id, expectedActorId: discovery.actor.id});
    if (!current()) return;
    const destination = discovery.spaces.length === 1 ? discovery.spaces[0]!.id : '';
    const retainContext = createContextRetention(createMaterialUploader(document, () => current() ? client : undefined, () => destination));
    if (discovery.inspection?.mode !== 'local') throw Error('当前 DancingAI 简单接入需要服务提供 local Runtime；认证宿主请使用独立的可信接入。');
    host = borrowed.runtime.openReviewPageHost({search: '?dancingai=true', mount(bridge) {
      const pageBridge = {...bridge, subscribeComponentChanges(listener: () => void) {
        const lease = borrowed.runtime.acquireLocalComponents(document);
        const unsubscribe = lease?.subscribe(listener);
        return () => {unsubscribe?.(); lease?.dispose();};
      }};
      page = mountInspectionPage(pageBridge, {document, parent, inspectionClientUrl: source.inspectionClientUrl,
        serverUrl: source.serverUrl, frames: options.frames === false ? false : {...options.frames, serviceEndpoint: source.endpoint}, reconnectOnDisconnect: true,
        closeHost() {host?.close();},
        feedbackService: {client, managementUrl: new URL('ui/', source.endpoint).href, isCurrent: current,
          subscribe(listener) {listeners.add(listener); return () => listeners.delete(listener);}},
        async contextRetention(capture, signal) {
          if (!current()) throw Error('原反馈页面已结束。');
          const combined = AbortSignal.any([signal, lifetime.signal]);
          const contextClient = createContextClient({...address, signal: combined, expectedActorId: discovery.actor.id});
          const response = await retainContext(capture, {client: contextClient, signal: combined, current,
            binding: JSON.stringify([source.endpoint, discovery.server.id, discovery.actor.id, destination])});
          if (response.result.state !== 'saved') return response.result;
          if (response.readUrl) return {...response.result, reference: {...response.result.reference, readUrl: response.readUrl}};
          if (discovery.spaces.length === 1) return {...response.result, reference: {...response.result.reference, service: {serverId: discovery.server.id, spaceId: discovery.spaces[0]!.id}}};
          return {state: 'failed', effect: 'partial', message: '材料已保存，但服务没有提供可读取地址或唯一反馈空间；原材料保留。', steps: response.result.steps};
        },
      });
      if (options.development) {
        const development = options.development;
        const mountSubject = (initialTask: typeof development.initialTask) => mountInspectionPage(pageBridge, {
          document, parent: development.parent, role: 'subject', dom: 'document',
          initialTask, frames: false, inspectionClientUrl: source.inspectionClientUrl,
          serverUrl: source.serverUrl, reconnectOnDisconnect: true, closeHost() {},
          feedbackService: {client, managementUrl: new URL('ui/', source.endpoint).href, isCurrent: current,
            subscribe(listener) {listeners.add(listener); return () => listeners.delete(listener);}},
        });
        subject = mountSubject(development.initialTask);
        resetSubject = async task => {subject?.dispose(); subject = mountSubject(task); await subject.ready;};
      }
      return {element: parent, dispose() {subject?.dispose(); page?.dispose();}};
    }});
    if (!page) throw Error('DancingAI Runtime 未能挂载反馈工作区。');
    await Promise.all([page.ready, subject?.ready]);
  })();
  return {ready, async resetScene(task: 'feedback' | 'runtime' | 'html' | 'css') {
    const generation = ++sceneGeneration;
    await ready;
    if (!disposed && generation === sceneGeneration) await resetSubject?.(task);
  }, get subject() {return subject;}, pick() {if (!disposed) void ready.then(() => {if (!disposed) page?.pick();}).catch(() => {});}, suspend() {page?.suspend();}, open() {if (!disposed) void ready.then(() => {if (!disposed) page?.open();}).catch(() => {});}, dispose() {
    if (disposed) return;
    disposed = true; lifetime.abort(); for (const listener of listeners) listener();
    try {host?.dispose(); subject?.dispose(); page?.dispose();} finally {parent.remove(); listeners.clear(); borrowed.release();}
  }};
}
