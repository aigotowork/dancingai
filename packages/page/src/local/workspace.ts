import {identifyPageHost} from '../automation.js';
/** Headless SDK resources for the canonical Runtime Workspace. */
import {addressedProject, parseServiceEndpoint} from '@dancingai/api/service';
import {bindModalSurface} from '@dancingai/ui/dom';
import { mountIdeasWorkspace } from "../feedback-ui/ideas/index.js";
import type { ContextCapture, ContextComposer, CompositionHistory, CompositionSubmitResult } from "../feedback-ui/context-composer/index.js";
import { createContextPersistence, createPageIdeaPersistence } from "../context-workspace/persistence.js";
import { createPageFeedbackSession } from "../feedback-session/adapter.js";
import { createPageEditorPresentation } from "../feedback-session/presentation.js";
import { createPageHtmlScope } from "../context-workspace/html/scope.js";
import { mountWorkspaceHost } from "./host.js";
import type { InspectionPageEnhancement, InspectionPageEnhancementHost, MountLocalInspectionPageOptions } from "./contracts.js";
import { projectAccessMessages, type LocalFeedbackServiceMount } from "../service-feedback/local/contracts.js";

export function createLocalPageWorkspace(document: Document, options: MountLocalInspectionPageOptions) {
  const events = new document.defaultView!.AbortController();
  const element = document.createElement("div");
  element.setAttribute("data-dancingai-page-tools", "local");
  const shadow = element.attachShadow({ mode: "open" }); const editorContainer = document.createElement("div"), extra = document.createElement("div");
  editorContainer.className = "inspection-local-editor";
  extra.className = "inspection-local-extra";
  let persistent = true;
  try {const view = document.defaultView!; void view.localStorage; if (!view.indexedDB) persistent = false;} catch {persistent = false;}
  const session = createPageFeedbackSession(document, false); const serviceLifetime = new AbortController(), switchGuards = new Set<() => boolean>(), serviceChanges = new Set<() => void>(); const listeners = new Set<() => void>();
  const preferenceKey='dancingai.feedback.connection.v1';
  let savedConnection:{endpoint?:string;spaceId?:string}={};
  try{const value=JSON.parse(document.defaultView!.localStorage.getItem(preferenceKey)??'{}');if(value&&typeof value.endpoint==='string')savedConnection={endpoint:parseServiceEndpoint(value.endpoint).url,...(typeof value.spaceId==='string'?{spaceId:value.spaceId}:{})};}catch{}
  const managed=options.service&&!!(options.service.endpoint||options.service.token||options.service.headers||options.service.credentials||options.service.fetch||options.service.expectedActorId||options.service.managementUrl);
  let serviceOptions: false | import('./contracts.js').InspectionFeedbackServiceOptions = options.service===false?false:{...options.service,...(!managed?savedConnection:{})};
  function rememberConnection(){const value=service?.configuration();if(!value||managed)return;try{document.defaultView!.localStorage.setItem(preferenceKey,JSON.stringify({endpoint:value.endpoint,spaceId:value.spaceId}));}catch{}}

  let disposed = false, serviceDisconnected = false, presentations = 0; let service: LocalFeedbackServiceMount | undefined;
  type EnhancementEntry = { value: InspectionPageEnhancement; leases: number; busy: boolean; activation?: AbortController; cleanup?: () => void };
  const enhancements = new Map<string, EnhancementEntry>();
  let state = { managementUrl: undefined as string | undefined, borrowed: false, message: persistent ? "" : "此页面无法使用持久存储；当前内容仅在内存中，刷新前请复制或导出。", serviceAttention: "", connectionRequest: 0, connection:{status:'disconnected',endpoint:serviceOptions&&serviceOptions.endpoint||new URL('/dancingai/',document.URL).href,spaceId:'',spaces:[],busy:false,locked:false,message:''} as import('../service-feedback/local/contracts.js').FeedbackConnectionState, enhancements: [] as { id: string; label: string; busy: boolean; active: boolean }[] };
  function update(patch: Partial<typeof state>) {
    if (disposed) return;
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  }
  const report = (message: string) => update({ message });
  const accountFeedback = !!(options.service && options.service.accountSession);
  const expectsProject = () => !!state.connection.endpoint && !!addressedProject(state.connection.endpoint);
  const showConnection = () => update({connectionRequest: state.connectionRequest + 1});
  function disconnectService() { serviceDisconnected = true; service?.disconnect(); }
  const scope = createPageHtmlScope(document, () => {
    presentation.suspend();
    if (service ? !service.refreshAccountAfterNavigation() : !(options.service && options.service.accountSession)) disconnectService();
    for (const entry of enhancements.values()) stopEnhancement(entry);
    presentation.refreshProvider();
    report("页面地址已变化；原文字和冻结材料保留。");
  });
  let composer: ContextComposer | undefined; let editorPresentation: ReturnType<typeof createPageEditorPresentation> | undefined;
  let editorHeading: HTMLElement | null = null;
  const headingListeners = new Set<(heading: HTMLElement | null) => void>();
  function ensureEditor() {
    if (composer) return composer;
    let historyReader: CompositionHistory | undefined;
    composer = mountIdeasWorkspace({
      document,
      container: editorContainer,
      presentation: "standard",
      persistence: options.persistence ?? createContextPersistence(document, persistent),
      ideas: options.ideas ?? createPageIdeaPersistence(document, persistent, undefined, !options.persistence),
      submission: {
        history: {
          subscribeScope(listener) {
            let admitted = service?.client?.(), space = service?.configuration().spaceId;
            const update = () => {
              const next = service?.client?.(), nextSpace = service?.configuration().spaceId;
              if (next === admitted && nextSpace === space) return;
              admitted = next; space = nextSpace;
              historyReader = undefined;
              listener();
            };
            serviceChanges.add(update);
            return () => serviceChanges.delete(update);
          },
          parked: {
            async list() {return await service?.parked()?.list() ?? [];},
            async lookup(id, signal) {
              const parked = service?.parked();
              if (!parked) throw Error('请连接原项目后核对。');
              return parked.lookup(id, signal);
            },
          },
          async list(signal) {
            if (state.connection.projectAccess) throw Error(projectAccessMessages[state.connection.projectAccess]);
            const source = service?.history();
            if (!source) throw Error('反馈服务未连接或尚未确定反馈空间，请连接后重新读取。本地草稿仍保留。');
            const listing = await source.list(signal);
            historyReader = source;
            return listing;
          },
          async read(id, signal) {
            if (!historyReader) throw Error('请先读取已发送反馈列表。');
            return historyReader.read(id, signal);
          },
        },
        label: "发送反馈",
        available: () => !!service?.isConnected() && !state.connection.projectAccess,
        unavailableMessage() {
          if (!accountFeedback && !expectsProject()) return;
          const connection = state.connection;
          if (connection.projectAccess) return `尚未发送：${projectAccessMessages[connection.projectAccess]} 原草稿保留。`;
          if (connection.busy || connection.status === 'locating' || connection.status === 'connecting')
            return '尚未发送：正在检查反馈连接，草稿保留。';
          if (accountFeedback && (connection.status === 'unauthorized' || connection.status === 'not-found'))
            return '尚未发送：当前账户无法提交到此项目。请检查登录状态或输入项目令牌。草稿保留。';
          return '尚未发送：反馈服务未连接，请检查连接。草稿保留。';
        },
        onUnavailable() { if (accountFeedback || expectsProject()) showConnection(); },
        ...(accountFeedback ? {savedFeedbackUrl: (result: Extract<CompositionSubmitResult, {state: 'saved'}>) => service?.savedFeedbackUrl(result)} : {}),
        subscribe(listener: () => void) { serviceChanges.add(listener); return () => { serviceChanges.delete(listener); }; },
        async park() {return await service?.park() ?? false;},
        readOriginal() { return service?.original(); },
        async submit(content) { return service ? service.submit(content) : { state: "failed" as const, message: "反馈服务未连接；正文保留。" }; },
        async submitMany(contents) { return service ? service.submitMany(contents) : { state: "failed" as const, message: "反馈服务未连接；原会话保留。" }; },
        async recover(content) { return service ? service.recover(content) : { state: "unknown" as const, message: "请恢复原连接后核对原请求。" }; },
      },
      localReferences: () => service?.referenceScope(),
      publishMaterials:materials=>{if(!service)throw Error('反馈服务未连接；原图片和文件保留。');return service.publishMaterials(materials);},
      retain:(capture,signal)=>{if(!service)throw Error('反馈服务未连接；原材料保留。');return service.retain(capture,signal);},
      canSwitch: () => [...switchGuards].every((allowed) => allowed()),
      onHeading(heading) { editorHeading = heading; [...headingListeners].at(-1)?.(heading); },
      onBrowse: () => { if (!editorPresentation?.browse()) presentation.pick(); },
      onClose: () => { if (!editorPresentation?.close()) presentation.closeFeedback(); },
    });
    session.mount.attach(composer);
    editorPresentation = createPageEditorPresentation(editorContainer, composer, editorBinding.bindHeading);
    return composer;
  }
  const editorBinding = {
    element: editorContainer,
    composer: () => composer,
    bindHeading(listener: (heading: HTMLElement | null) => void) {
      // Restore the controls before handing them to another Studio heading.
      [...headingListeners].at(-1)?.(null);
      headingListeners.add(listener); listener(editorHeading);
      return () => {
        const current = [...headingListeners].at(-1) === listener;
        headingListeners.delete(listener);
        if (!current) return;
        listener(null);
        [...headingListeners].at(-1)?.(editorHeading);
      };
    },
  };
  const presentation = mountWorkspaceHost(document, shadow, {
    editorBinding,
    feedback: () => service?.client?.(),
    async connect(endpoint:string, token?:string, remember?:boolean){await connectService(endpoint,token,remember);rememberConnection();},
    async selectSpace(id:string){if(!service)throw Error('请先连接反馈服务。');await service.selectSpace(id);rememberConnection();},
    async disconnect(){serviceDisconnected = true; await service?.forgetSession();},
    async check(endpoint:string, token?:string){await loadService(true); if(!service) throw Error('反馈服务尚未准备。'); return service.check(endpoint,token);},
    react: options.react !== false,
    session: { ...session, mount: { ...session.mount, setOpen(callback: () => void) { session.mount.setOpen(() => { if (!editorPresentation?.show()) callback(); }); } } },
    getComposer: () => composer,
    ensureEditor,
    closeEditor: () => editorPresentation?.close() ?? false,
    provider: () => scope.current(),
    getSnapshot: () => state,
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    enhance(id) { const entry = enhancements.get(id); if (entry) activateEnhancement(entry); },
  });
  shadow.append(extra);
  (options.parent ?? document.body).append(element);
  identifyPageHost(element, "page-tools");
  const releaseModalSurface = bindModalSurface(element);
  async function editor() { await presentation.ready; if (disposed) return null; await presentation.open(); const value = ensureEditor(); await value.ready; return disposed ? null : value; }
  function open(library = false) {
    if (!disposed) {
      for (const entry of enhancements.values()) stopEnhancement(entry);
      void presentation.open(library);
    }
  }
  const suspend = () => {
    presentation.suspend();
    disconnectService();
    for (const entry of enhancements.values()) stopEnhancement(entry);
  };
  document.defaultView!.addEventListener("pagehide", suspend, {signal: events.signal});
  let serviceLoaded: Promise<void> | undefined;
  function loadService(explicit = false) {
    return serviceLoaded ??= Promise.resolve()
          .then(async () => {
            const { mountLocalFeedbackService } = await import("../service-feedback/local/index.js");
            if (disposed || serviceLifetime.signal.aborted) return;
            service = mountLocalFeedbackService(
              {
                document,
                signal: serviceLifetime.signal,
                editor,
                changed() {
                  if(service)update({connection:service.configuration()});
                  for (const listener of serviceChanges) listener();
                },
                managementUrl(url) { update({ managementUrl: url }); },
                attention(serviceAttention) { update({ serviceAttention }); },
                guardSwitch(allowed) { switchGuards.add(allowed); return () => { switchGuards.delete(allowed); }; },
              },
              serviceOptions || {},
              serviceDisconnected || explicit,
            );
          })
           .catch((error) => {serviceLoaded = undefined; throw error;});
  }
  if (serviceOptions !== false) void loadService().catch(error => report(String(error)));
  function syncEnhancements() { update({ enhancements: [...enhancements.values()].map((entry) => ({ id: entry.value.id, label: entry.value.label, busy: entry.busy, active: !!entry.activation })) }); }
  function stopEnhancement(entry: EnhancementEntry) {
    entry.activation?.abort();
    delete entry.activation;
    try { entry.cleanup?.(); } catch (error) { report(error instanceof Error ? error.message : String(error)); }
    delete entry.cleanup;
    entry.busy = false;
    syncEnhancements();
  }
  function activateEnhancement(owned: EnhancementEntry) {
    if (disposed) return;
    if (owned.activation) { stopEnhancement(owned); return; }
    presentation.suspend();
    const activation = new AbortController();
    owned.activation = activation;
    owned.busy = true;
    syncEnhancements();
    const host: InspectionPageEnhancementHost = {
      document,
      container: extra,
      signal: activation.signal,
      editor,
      editorPresentation: () => (!disposed && !activation.signal.aborted ? (editorPresentation?.port ?? null) : null),
      addLocalCapture: (capture) => session.addLocal(capture),
      report,
      takePresentation() { presentations++; update({ borrowed: true }); editorPresentation?.setActive(true); let released = false; return () => { if (released) return; released = true; presentations--; if (!presentations) { editorPresentation?.setActive(false); } if (!disposed && !presentations) update({ borrowed: false }); }; },
      close() { if (owned.activation === activation) { stopEnhancement(owned); open(); } },
      showLocal: open,
    };
    void Promise.resolve()
      .then(() => owned.value.open(host))
      .then(
        (cleanup) => {
          if (typeof cleanup === "function") {
            if (activation.signal.aborted || disposed) cleanup(); else owned.cleanup = cleanup;
          }
        },
        (error) => { report(String(error)); if (owned.activation === activation) stopEnhancement(owned); },
      )
      .finally(() => { if (owned.activation === activation) { owned.busy = false; syncEnhancements(); } });
  }
  function addEnhancement(value: InspectionPageEnhancement) {
    if (disposed) throw Error("Inspection Page 已结束。");
    if (!value.id.trim() || !value.label.trim()) throw TypeError("Enhancement requires an id and label.");
    let entry = enhancements.get(value.id);
    if (entry && entry.value !== value) throw Error(`Inspection enhancement already registered: ${value.id}`);
    if (!entry) { entry = { value, leases: 0, busy: false }; enhancements.set(value.id, entry); syncEnhancements(); }
    const owned = entry;
    owned.leases++;
    let released = false;
    return () => { if (released) return; released = true; if (--owned.leases === 0) { stopEnhancement(owned); enhancements.delete(value.id); syncEnhancements(); } };
  }
  async function connectService(endpoint: string, token?: string, remember?: boolean) {
      if (disposed) throw Error('原工作区已结束，请刷新页面。');
      endpoint = parseServiceEndpoint(endpoint).url;
      serviceDisconnected = false;
      if (serviceOptions === false) serviceOptions = {endpoint};
      await loadService(true);
      if (disposed || !service) throw Error('原工作区已结束。');
      await service.refresh(endpoint, token, remember);
      const result = service.state();
      if (result.state === 'unauthorized' && !token && addressedProject(endpoint)) return result;
      if (result.state !== 'connected') {
        const issue = service.configuration().projectAccess;
        throw Error(issue ? projectAccessMessages[issue] : result.state === 'not-found' ? '未找到反馈项目，请检查完整项目地址。' :
          `反馈服务连接失败：${'message' in result ? result.message : '请检查地址、登录状态或页面跨域配置。'}`);
      }
      return result;
    }
  return {
    element,
    htmlTarget(element: Element) {if(disposed)throw Error('原HTML工作区已结束。');const provider=scope.current();return {kind:'html' as const,id:provider.registerElement(element),scopeId:provider.scopeId};},
    ready: presentation.ready,
    open() {element.hidden = false; open();},
    reveal() {element.hidden=false;element.dispatchEvent(new document.defaultView!.CustomEvent("dancingai:reveal"));},
    suspend() {presentation.suspend(); element.hidden = true;},
    pick: () => presentation.pick(),
    addLocalCapture: (capture: ContextCapture) => session.addLocal(capture),
    addEnhancement,
    async refreshService() { serviceDisconnected = false; if (serviceOptions !== false) await loadService(); if (!disposed) await service?.refresh(); },
    connectService,
    disconnectService,
    dispose() {
      if (disposed) return;
      presentation.suspend();
      for (const entry of enhancements.values()) stopEnhancement(entry);
      disposed = true;
      serviceLifetime.abort();
      service?.dispose();
      events.abort();
      presentation.dispose();
      editorPresentation?.dispose();
      session.dispose();
      composer?.dispose();
      scope.dispose();
      listeners.clear();
      switchGuards.clear();
      serviceChanges.clear();
      enhancements.clear();
      releaseModalSurface();
      element.remove();
    },
  };
}
