import {readFrameContext, withFrameContext} from '../frames/context.js';
import {readInspectionPage} from '@icomment/sources/browser/context';
/** @aiPurpose Compose one contract-bound page client over original providers, Notes owner and presentation ports. */
import {createLocalContractClient, describeContract, type LocalContractHandlers, type OperationDescription, type ProjectionDiagnostic} from '@dancingai/service-contract';
import {type HtmlInspectionProvider} from '@icomment/sources/browser/context';
import {readFeedbackElementContext} from '../service-feedback/source-positions.js';
import {createCssOverrideLease, createCssThemeLease, readElementCss, readPageCssTokens, type CssOverrideLease, type CssThemeLease, type CssOverride} from '@icomment/sources/browser';
import {correlateInspectionResult, type RpcContractMethod} from '@dancingai/inspection-contracts/protocol';
import {createBrowserReactObserver, inspectionElementFromPoint} from '@dancingai/inspection/react';
import {feedbackServiceContract, type FeedbackClient} from '@dancingai/api/feedback';
import {pageCapabilityContract, pageRuntimeContract, type PageCapabilityClient, type PageTarget} from './contract.js';
import {notesContract, notesProcedure} from '../feedback-ui/context-composer/native-contract.js';
import {captureStudioHtmlScreenshot} from '../context-workspace/studio-capture.js';
import {captureHtmlPageContext, isHtmlTool} from '../context-workspace/html/provider.js';
import {createRuntimeInspectionProvider} from '../context-workspace/provider.js';
import {pageSessionId} from '../feedback-session/identity.js';
import type {PageFeedbackSession} from '../feedback-session/adapter.js';
import type {PageV2Scope} from '../v2/contracts.js';
import type {ContextJson} from '@dancingai/inspection-contracts/context';
import {createPageResources, encodeBytes} from './resources.js';
import {createHtmlHighlight} from '../context-workspace/html/picker.js';
import {capturePageConsoleErrors} from '../context-workspace/console.js';
import type {ClientConsoleContextReader} from '@dancingai/inspection/client';
import {createObjectService} from './objects/service.js';
import {captureLocalReactImage} from '../local/react-image.js';

export interface PageCapabilityHostOptions {
  document: Document;
  html(): HtmlInspectionProvider;
  runtime(): PageV2Scope | null | undefined;
  notes: PageFeedbackSession;
  panels: Omit<PageCapabilityClient['panels'], 'highlight'>;
  localReact?(): boolean;
  feedback?(): FeedbackClient | undefined;
  console?(): ClientConsoleContextReader | undefined;
}
const json = (value: unknown): ContextJson => JSON.parse(JSON.stringify(value));
export interface PageCapabilityEvent {cursor: number; type: string; at: string; data: ContextJson}
export interface PageCapabilityHost {
  readonly apiVersion: '1';
  readonly client: PageCapabilityClient;
  describe(filter?: {capability?: string; method?: string; schemas?: boolean}): {diagnostics: readonly ProjectionDiagnostic[]; operations: (OperationDescription & {availability: {status: 'available'} | {status: 'unavailable'; reason: string}})[]};
  invoke(input: {method: string; input?: unknown}): Promise<unknown>;
  getStatus(): {apiVersion: string; documentId: string; url: string; title: string; current: boolean; runtime: string};
  whenReady(input?: {capabilities?: readonly string[]; timeoutMs?: number}): Promise<{ready: boolean; unavailable: string[]}>;
  emit(type: string, data: ContextJson): void;
  subscribe(listener: (event: PageCapabilityEvent) => void): () => void;
  dispose(): void;
}

/** @aiPurpose Bind actual page capabilities. @aiUsage The mounting host owns disposal; exposed clients only borrow its original state. */
export function createPageCapabilityHost(options: PageCapabilityHostOptions): PageCapabilityHost {
  const {document} = options, view = document.defaultView!, href = document.location.href, documentId = pageSessionId(document);
  let disposed = false, cursor = 0;
  const previews = new Map<string, {element: Element; lease: CssOverrideLease; current(): boolean; values: readonly CssOverride[]}>();
  const themes = new Map<string, CssThemeLease>();
  let localObserver: ReturnType<typeof createBrowserReactObserver> | undefined;
  const localScopeId = pageSessionId(document);
  let htmlHighlight: ReturnType<typeof createHtmlHighlight> | undefined;
  let runtimeHighlight: ReturnType<NonNullable<PageV2Scope['acquireComponentPresentation']>>;
  function clearHighlight() {htmlHighlight?.dispose(); htmlHighlight = undefined; runtimeHighlight?.dispose(); runtimeHighlight = undefined;}
  const events: {cursor: number; type: string; at: string; data: ContextJson}[] = [];
  const listeners = new Set<(event: typeof events[number]) => void>();
  const current = () => !disposed && view.document === document && document.location.href === href;
  function assertCurrent() {if (!current()) throw Object.assign(new Error('Original page capability scope ended'), {code: 'STALE_SCOPE'});}
  function emit(type: string, data: ContextJson) {
    if (disposed) return;
    const event = {cursor: ++cursor, type, at: new Date().toISOString(), data: structuredClone(data)};
    events.push(event); if (events.length > 256) events.shift();
    for (const listener of listeners) {try {listener(structuredClone(event));} catch { /* A consumer cannot interrupt domain dispatch. */ }}
  }
  function runtime() {assertCurrent(); const scope = options.runtime(); if (!scope?.isCurrent()) throw Object.assign(new Error('No admitted Runtime scope for this page'), {code: 'UNAVAILABLE'}); return scope;}
  function target(element: Element, provider = options.html()): PageTarget {
    return {kind: 'html', id: provider.registerElement(element), scopeId: provider.scopeId};
  }
  function element(ref: PageTarget): Element {
    assertCurrent(); const provider = options.html();
    const value = ref.kind === 'html' && ref.scopeId === provider.scopeId ? provider.resolveElement(ref.id) : undefined;
    if (!value || isHtmlTool(value)) throw Object.assign(new Error('Original HTML target is stale or unavailable'), {code: 'STALE_SCOPE'});
    return value;
  }
  const cssOptions = {document, isPagePermitted: current, isToolUiTarget: isHtmlTool};
  const notesHandlers: LocalContractHandlers = Object.fromEntries(describeContract(notesContract).operations.map(({id: method}) => [method, async (input: never) => {
    const result = await options.notes.callNotes(method, json(input));
    if (notesProcedure(method)?.['~orpc'].meta.effect === 'write' && result && typeof result === 'object' && !Array.isArray(result) && (result.state === 'accepted' || result.state === 'saved')) emit('notes.changed', {method, state: result.state});
    return result;
  }]));
  const notes = createLocalContractClient(notesContract, notesHandlers).client;
  const resources = {...createPageResources(notes, () => pageSessionId(document)), async captureConsole() {const reader = options.console?.(); if (!reader) throw Error('No original Console reader in this host'); const result = await capturePageConsoleErrors(document, new AbortController().signal, reader); assertCurrent(); return result;}};
  const html: PageCapabilityClient['html'] = {
    readStructure: async input => options.html().readStructure({...(input.root ? {rootId: (element(input.root), input.root.id)} : {}), depth: input.depth, technical: input.technical}),
    query: async ({selector, limit = 100}) => {
      const provider = options.html();
      const items = [], matches = document.querySelectorAll(selector); let truncated = false;
      for (const value of matches) {
        if (isHtmlTool(value) || provider.canRegisterElement?.(value) === false) continue;
        if (items.length >= limit) {truncated = true; break;}
        items.push({target: target(value, provider), tag: value.localName, text: value.textContent?.slice(0, 256) ?? ''});
      }
      return {items, truncated};
    },
    readTarget: async ({target}) => withFrameContext(document, {snapshot: readFeedbackElementContext(element(target), cssOptions)}).snapshot,
    getTargetAtPoint: async ({x, y}) => {const value = document.elementFromPoint(x, y); return {target: value && !isHtmlTool(value) ? target(value) : null};},
    readBox: async ({target}) => {const rect = element(target).getBoundingClientRect(); return {target, box: {x: rect.x, y: rect.y, width: rect.width, height: rect.height}, capturedAt: new Date().toISOString()};},
    readAccessibility: async ({target}) => {const value = element(target); return {target, role: value.getAttribute('role'), label: value.getAttribute('aria-label'), labelledBy: value.getAttribute('aria-labelledby'), description: value.getAttribute('aria-description'), hidden: value.getAttribute('aria-hidden') === 'true' || value.hasAttribute('hidden'), disabled: value.hasAttribute('disabled') || value.getAttribute('aria-disabled') === 'true', tabIndex: 'tabIndex' in value ? Number(value.tabIndex) : -1, text: value.textContent?.slice(0, 4096) ?? '', basis: 'dom-derived'};},
    capture: async ({target, screenshotRole}) => {element(target); const result = screenshotRole ? await captureStudioHtmlScreenshot(options.html(), document, target.id, screenshotRole) : await options.html().capture(target.id); assertCurrent(); element(target); return withFrameContext(document, result);},
    capturePage: async ({kind}) => {const result = await captureHtmlPageContext(options.html(), document, kind, new AbortController().signal); assertCurrent(); return result;},
  };
  function preview(id: string, allowStale = false) {const value = previews.get(id); if (!value) throw Error('Unknown preview ID'); if (!allowStale && !value.current()) {value.lease.dispose(); previews.delete(id); throw Error('Original CSS target ended');} return value;}
  const css: PageCapabilityClient['css'] = {
    readPage: async () => readPageCssTokens(cssOptions),
    readTarget: async ({target}) => readElementCss(element(target), cssOptions),
    capture: async ({target}) => {const observation = target ? readElementCss(element(target), cssOptions) : readPageCssTokens(cssOptions); return {source: 'file', name: 'css-observation.json', mediaType: 'application/json', base64: encodeBytes(new TextEncoder().encode(JSON.stringify(observation))), page: {...readInspectionPage(document), frame: readFrameContext(document)}, capturedAt: observation.capturedAt, gaps: observation.gaps.map(gap => gap.message)};},
    preview: {
      create: async ({target}) => {
        if (previews.size >= 32) throw Error('CSS preview limit reached');
        const original = target ? element(target) : document.documentElement;
        // Multiple overlapping leases cannot safely restore one another's values.
        if ([...previews.values()].some(value => value.element === original)) throw Error('Target already has an API preview');
        const previewId = pageSessionId(document), lease = createCssOverrideLease(original, cssOptions);
        previews.set(previewId, {element: original, lease, current: () => current() && original.isConnected && (!target || options.html().resolveElement(target.id) === original), values: []});
        emit('css.preview.changed', {previewId, state: 'created'}); return {previewId};
      },
      apply: async ({previewId, values}) => {const value = preview(previewId), result = value.lease.apply(values); value.values = structuredClone(values); emit('css.preview.changed', {previewId, state: 'applied'}); return result;},
      read: async ({previewId}) => {const value = preview(previewId); return {previewId, values: value.values.map(item => ({...item})), styles: readElementCss(value.element, cssOptions)};},
      reset: async ({previewId}) => {const value = preview(previewId, true), result = value.lease.reset(); value.values = []; emit('css.preview.changed', {previewId, state: 'reset'}); return result;},
      release: async ({previewId}) => {const value = preview(previewId, true), result = value.lease.dispose(); previews.delete(previewId); emit('css.preview.changed', {previewId, state: 'released'}); return result;},
    },
    theme: {
      create: async () => {if (themes.size) throw Error('A theme preview is already active'); const choices = readPageCssTokens(cssOptions).themes, previewId = pageSessionId(document); themes.set(previewId, createCssThemeLease(choices, cssOptions)); return {previewId, choices: choices.map(item => ({...item, values: [...item.values]}))};},
      apply: async ({previewId, id, value}) => {const lease = themes.get(previewId); if (!lease) throw Error('Unknown theme preview'); const result = lease.apply(id, value); emit('css.theme.changed', {previewId, id, value}); return result;},
      reset: async ({previewId}) => {const lease = themes.get(previewId); if (!lease) throw Error('Unknown theme preview'); return lease.reset();},
      release: async ({previewId}) => {const lease = themes.get(previewId); if (!lease) throw Error('Unknown theme preview'); const result = lease.dispose(); themes.delete(previewId); return result;},
    },
  };
  const handlers: Record<string, (input: never) => unknown> = {};
  function bind(prefix: string, value: object) {for (const [key, item] of Object.entries(value)) {const name = prefix ? `${prefix}.${key}` : key; if (typeof item === 'function') handlers[name] = item; else if (item && typeof item === 'object') bind(name, item);}}
  const objects = createObjectService({document, documentId, localScopeId, assertCurrent, html: options.html, runtime: options.runtime, localEnabled: () => options.localReact?.() !== false, captureLocalImage: id => captureLocalReactImage(document, observer(), id), client: () => binding.client});
  bind('', {html, objects, notes: {...notes, lookupRequest: ({requestId}: {requestId: string}) => options.notes.outcome(requestId), acknowledge: async ({requestId}: {requestId: string}) => ({acknowledged: await options.notes.acknowledge(requestId)})}, css, resources, panels: {...options.panels,
    select: async (input: {target: PageTarget}) => {if (input.target.kind === 'html') element(input.target); else if (input.target.scopeId !== runtime().key) throw Error('Original component scope ended'); const result = await options.panels.select(input); assertCurrent(); if (result.accepted) emit('selection.changed', json(input)); return result;},
    highlight: async ({target}: {target: PageTarget | null}) => {clearHighlight(); if (!target) return {accepted: true}; if (target.kind === 'html') {const value = element(target); htmlHighlight = createHtmlHighlight(document); htmlHighlight.show(value);} else {const scope = runtime(); if (target.scopeId !== scope.key) throw Error('Original component scope ended'); runtimeHighlight = scope.acquireComponentPresentation?.(); if (!runtimeHighlight) return {accepted: false}; await runtimeHighlight.highlightComponent(target.id); if (!current() || !scope.isCurrent()) {clearHighlight(); throw Error('Original highlight scope ended');}} return {accepted: true};},
  }, events: {read: async ({after = 0, limit = 100}: {after?: number; limit?: number}) => {const items = events.filter(event => event.cursor > after).slice(0, limit); return {items: structuredClone(items), cursor: items.at(-1)?.cursor ?? cursor, expired: after > cursor || (events.length > 0 && after < events[0]!.cursor - 1)};}}});
  function observer() {assertCurrent(); if (options.localReact?.() === false) throw Error('Local React observation is not enabled in this host'); return localObserver ??= createBrowserReactObserver(document);}
  function localRead(input: {scopeId: string; id: string}) {if (input.scopeId !== localScopeId) throw Object.assign(Error('Original local React observer scope ended'), {code: 'STALE_SCOPE'}); const detail = observer().read(input.id); if (!detail) throw Object.assign(Error('Original local React component is no longer available'), {code: 'NOT_FOUND'}); return detail;}
  handlers['runtime.local.readBox'] = (input: {scopeId:string;id:string}) => {localRead(input);return {box:observer().explore().boxes.find(item=>item.componentId===input.id)?.box??null};};
  handlers['runtime.local.list'] = () => ({scopeId: localScopeId, snapshot: observer().explore()});
  handlers['runtime.local.getAtPoint'] = (input: Parameters<PageCapabilityClient['runtime']['local']['getAtPoint']>[0]) => {const local = observer(), element = inspectionElementFromPoint(document, input.x, input.y); return {scopeId: localScopeId, id: element ? local.resolveElement(element) ?? null : null};};
  handlers['runtime.local.read'] = localRead;
  handlers['runtime.local.capture'] = input => {const detail = localRead(input); return {source: 'file', name: 'react-observation.json', mediaType: 'application/json', base64: encodeBytes(new TextEncoder().encode(JSON.stringify(detail))), page: {...readInspectionPage(document), frame: readFrameContext(document)}, capturedAt: new Date().toISOString(), gaps: detail.gaps};};
  for (const method of Object.keys(feedbackServiceContract)) handlers[`feedback.${method}`] = async input => {const client = options.feedback?.(); if (!client) throw Error('No original Feedback connection'); const result = await Reflect.apply(Reflect.get(client, method), client, [input]); if (Reflect.get(feedbackServiceContract, method)['~orpc'].meta.effect === 'read') assertCurrent(); return result;};
  handlers['runtime.getInfo'] = () => {const scope = runtime(); return {scopeId: scope.key, sessionId: scope.session.id, projectId: scope.session.projectId, capabilities: [...scope.capabilities]};};
  handlers['runtime.readStructure'] = (input: Parameters<PageCapabilityClient['runtime']['readStructure']>[0]) => {const scope = runtime(); return createRuntimeInspectionProvider(scope, document).readStructure(input);};
  handlers['runtime.capture'] = async (input: Parameters<PageCapabilityClient['runtime']['capture']>[0]) => {const scope = runtime(); if (input.target.kind !== 'component' || input.target.scopeId !== scope.key) throw Error('Original component target scope is stale'); return createRuntimeInspectionProvider(scope, document).capture(input.target.id);};
  for (const [method, procedure] of Object.entries(pageRuntimeContract)) handlers[`runtime.rpc.${method}`] = async (input: {sessionId: string; params?: never}) => {
    const scope = runtime(); if (input.sessionId !== scope.session.id) throw Error('Native RPC session differs from the original admitted page');
    const value = await scope.transport.request({method: method as RpcContractMethod, ...input});
    if (!scope.isCurrent() || !current()) throw Error('Original Runtime scope ended during the request');
    if (!correlateInspectionResult(procedure, value, input.params, {sessionId: scope.session.id, projectId: scope.session.projectId})) throw Error('Native Runtime result failed original request correlation');
    return value;
  };
  handlers['discovery.describe'] = input => json(binding.describe(input));
  handlers['discovery.getStatus'] = () => host.getStatus();
  handlers['discovery.whenReady'] = input => host.whenReady(input);
  const binding = createLocalContractClient(pageCapabilityContract, handlers, {available(method) {
    if (!current() && !['css.preview.reset', 'css.preview.release', 'css.theme.reset', 'css.theme.release'].includes(method)) return 'Original page capability scope ended';
    if (method.startsWith('runtime.local.')) return options.localReact?.() === false ? 'Local React observation is not enabled in this host' : undefined;
    if (method.startsWith('runtime.') && !options.runtime()?.isCurrent()) return 'No admitted Runtime scope for this page';
    if (method.startsWith('feedback.') && !options.feedback?.()) return 'No original Feedback connection for this page';
    if (method === 'resources.captureConsole' && !options.console?.()) return 'No original Console reader for this page';
    return undefined;
  }});
  const host: PageCapabilityHost = {
    apiVersion: '1' as const,
    client: binding.client,
    describe(filter = {}) {return binding.describe(pageCapabilityContract.discovery.describe['~orpc'].inputSchema!.parse(filter));},
    invoke: (input: {method: string; input?: unknown}) => binding.invoke(input.method, input.input),
    getStatus() {return {apiVersion: '1', documentId, url: href, title: document.title, current: current(), runtime: options.runtime()?.isCurrent() ? 'available' : 'unavailable'};},
    async whenReady(input: {capabilities?: readonly string[]; timeoutMs?: number} = {}) {
      pageCapabilityContract.discovery.whenReady['~orpc'].inputSchema!.parse(input);
      const deadline = Date.now() + Math.min(30000, Math.max(0, input.timeoutMs ?? 5000));
      const requested = input.capabilities ?? ['html', 'notes'];
      while (true) {assertCurrent(); const operations = binding.describe().operations; const unavailable = requested.flatMap(name => {const matched = operations.filter(operation => operation.id === name || operation.id.startsWith(name + '.')); return matched.length ? matched.filter(operation => operation.availability.status !== 'available').map(operation => operation.id) : [name];}); if (!unavailable.length || Date.now() >= deadline) return {ready: !unavailable.length, unavailable}; await new Promise<void>(resolve => setTimeout(resolve, 25));}
    },
    emit,
    subscribe(listener: (event: typeof events[number]) => void) {assertCurrent(); listeners.add(listener); return () => {listeners.delete(listener);};},
    dispose() {if (disposed) return; disposed = true; view.removeEventListener('pagehide', ended); for (const {lease} of previews.values()) lease.dispose(); for (const lease of themes.values()) lease.dispose(); themes.clear(); previews.clear(); clearHighlight(); localObserver?.dispose(); resources.dispose(); listeners.clear(); events.length = 0;},
  };
  const ended = (event: PageTransitionEvent) => {if (!event.persisted) host.dispose();}; view.addEventListener('pagehide', ended);
  return host;
}
