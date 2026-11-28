import {projectSessions} from './project-session.js';
import {checkProject} from './check.js';
import {createMaterialPublisher, createMaterialUploader} from '../materials.js';
import {createContextRetention} from '../context-retention.js';
import {canUploadAttachment} from '../upload.js';
import {createMessageHistory} from '../history.js';
/** Optional HTTP service composition. Loaded after the local shell; no Runtime imports. */
import { addressedProject, createServiceLayout, parseServiceEndpoint, locateInspectionService, ServiceConnectionError, type ServiceDescriptor } from "@dancingai/api/service";
import type { FeedbackClient, FeedbackServiceDiscovery } from "@dancingai/api/feedback";
import type { createServiceSubmission } from "../controller.js";
import type { InspectionFeedbackServiceOptions, InspectionServiceState, LocalFeedbackServiceHost, LocalFeedbackServiceMount } from "./contracts.js";
import type { PromptContent, CompositionSubmitResult } from "../../feedback-ui/context-composer/index.js";
import {createContextClient} from '@dancingai/api/context';

type Submission = ReturnType<typeof createServiceSubmission>;

/** One selected endpoint/admission, one original submission journal and the existing local composer. */
export function mountLocalFeedbackService(host: LocalFeedbackServiceHost, options: InspectionFeedbackServiceOptions = {}, initiallyDisconnected = false): LocalFeedbackServiceMount {
  const { document } = host; const headers = new Headers(options.headers);
  const accountSession = options.accountSession;
  const accountEndpoint = accountSession && options.endpoint ? parseServiceEndpoint(options.endpoint).url : undefined;
  if (accountSession && (!accountEndpoint || !addressedProject(accountEndpoint) || new URL(accountEndpoint).origin !== document.location.origin ||
      options.token || headers.has('authorization') || options.fetch || (options.credentials && options.credentials !== 'omit'))) {
    throw new TypeError('Account feedback requires a same-origin project with the standard fetch transport');
  }
  if (options.token) {
    if (!options.endpoint || !addressedProject(options.endpoint) || headers.has('authorization')) throw new TypeError('Use a token with an explicit project endpoint');
    headers.set('authorization', 'Bearer ' + options.token);
  }
  let disposed = false, epoch = 0, admitted = false, busy = false; let url = document.location.href, connection: AbortController | undefined; let descriptor: ServiceDescriptor | undefined, client: FeedbackClient | undefined, discovery: FeedbackServiceDiscovery | undefined; let submission: Submission | undefined, releaseSubmission: (() => void) | undefined;
  let selectedEndpoint = accountEndpoint ?? options.endpoint;
  let accountRefreshPending = false, manuallyDisconnected = initiallyDisconnected;
  const usesAccount = (endpoint = selectedEndpoint, auth = headers) => !!accountEndpoint && endpoint === accountEndpoint && !auth.has('authorization');
  const credentialsFor = (endpoint?: string, auth = headers): RequestCredentials => accountSession
    ? usesAccount(endpoint, auth) && !!accountSession.getSnapshot() ? 'same-origin' : 'omit'
    : options.credentials ?? 'same-origin';
  const sessions = projectSessions(document);
  const rememberEndpoint = options.endpoint && addressedProject(options.endpoint) && !options.token && !options.headers && !options.fetch &&
    !options.expectedActorId && (!options.credentials || options.credentials === 'omit') ? options.endpoint : undefined;
  let grant = rememberEndpoint ? sessions.read(rememberEndpoint) : undefined;
  if (grant) headers.set('authorization', 'Bearer ' + grant.token);
  let rejectedToken = false;
  let expiryTimer: ReturnType<typeof setTimeout> | undefined;
  function clearGrant() {
    clearTimeout(expiryTimer);
    if (grant && selectedEndpoint) sessions.forget(selectedEndpoint);
    grant = undefined;
    headers.delete('authorization');
  }
  function watchExpiry() {
    clearTimeout(expiryTimer);
    if (!grant) return;
    const remaining = grant.expires - Date.now();
    if (remaining <= 0) {clearGrant(); withdraw('反馈连接已到期，请重新连接。');}
    else expiryTimer = setTimeout(watchExpiry, Math.min(remaining, 24 * 60 * 60 * 1000));
  }
  let spaceId = "", message = "", location: InspectionServiceState = { state: "locating" }; let retainedSpaces: string[] = [];
  const terminal = (result: CompositionSubmitResult) => result.state === 'saved' || result.state === 'failed';
  const listeners = new Set<() => void>();
  const current = () => !disposed && !host.signal.aborted && admitted && !connection?.signal.aborted && document.defaultView?.document === document && document.location.href === url;
  const journalLocked = () => { const state = submission?.state(); return !!state && (state.blocked || state.pending || !!state.attempt && (!state.attempt.result || !terminal(state.attempt.result))); };
  const locked = () => journalLocked() || retainedSpaces.length > 0;
  const guard = host.guardSwitch(() => { if (retainedSpaces.length) return false; const state = submission?.state(); return !state || (!state.blocked && !state.pending && (!state.attempt || (!!state.attempt.result && terminal(state.attempt.result)))); });
  function state(next: InspectionServiceState) {
    if (next.state === 'unauthorized' && next.status === 401) {
      rejectedToken ||= headers.has('authorization');
      if (grant) clearGrant();
    } else if (next.state === 'connected') rejectedToken = false;
    location = next;
    try { options.onStateChange?.(structuredClone(next)); } catch {
      /* An observer cannot grant or revoke an effect. */
    }
    publish();
  }
  function publish() {
    if (disposed) return;
    const journal = submission?.state(), attempt = journal?.attempt; const result = attempt?.result;
    host.attention?.(journal?.pending ? '' : result?.state === "partial" ? result.message : journal?.blocked ? "原请求需核对" : attempt && (!result || !terminal(result)) ? "有一条反馈的发送结果尚未确认，请核对。" : retainedSpaces.length && !submission ? "请选择原反馈空间。" : message);
    const managementEndpoint = discovery?.endpoint ?? descriptor?.endpoint;
    host.managementUrl?.(options.managementUrl ?? (managementEndpoint ? new URL(createServiceLayout(managementEndpoint).uiPath, managementEndpoint).href : undefined));
    host.changed?.();
    if (accountRefreshPending && !busy && !journal?.pending) {
      accountRefreshPending = false;
      queueMicrotask(() => {if (!disposed && !manuallyDisconnected && usesAccount()) void refreshConnection();});
    }
  }
  function withdraw(reason: string) {
    if (disposed) return;
    admitted = false;
    epoch++;
    connection?.abort();
    busy = false;
    message = reason;
    for (const listener of listeners) listener();
    state({ state: "disconnected" });
  }
  function failure(error: unknown) {
    admitted = false;
    connection?.abort();
    for (const listener of listeners) listener();
    message = error instanceof Error ? error.message : String(error);
    if (error instanceof ServiceConnectionError) { if (error.status === 401 || error.status === 403) { state({ state: "unauthorized", endpoint: descriptor?.endpoint ?? discovery?.endpoint ?? selectedEndpoint ?? "", status: error.status }); return; } if (error.status === 409) { state({ state: "incompatible", message }); return; } }
    state({ state: "unreachable", message });
  }
  async function refresh(endpoint?: string) {
    const requested = endpoint === undefined ? selectedEndpoint : parseServiceEndpoint(endpoint).url;
    if (endpoint !== undefined && requested !== selectedEndpoint) {
      if (busy || locked()) throw Error('请先核对原请求或等待当前操作完成，不能更换反馈服务。');
      if (options.headers || (options.credentials && requested !== accountEndpoint) || options.fetch || options.expectedActorId || options.managementUrl)
        throw Error('此工作区的服务由宿主管理，请通过宿主修改服务地址。');
      clearGrant();
      rejectedToken = false;
      selectedEndpoint = requested;
      headers.delete('authorization');
    }
    if (disposed || busy || submission?.state().pending) return;
    const pinned = locked() ? discovery?.endpoint : undefined;
    if (pinned && endpoint && endpoint !== pinned) { message = "请先核对并确认原请求，不能更换反馈服务。"; publish(); return; }
    admitted = false;
    connection?.abort();
    for (const listener of listeners) listener();
    const abort = new AbortController();
    connection = abort;
    const generation = ++epoch;
    url = document.location.href;
    busy = true;
    message = "";
    state({ state: "locating" });
    try {
      const selected = pinned ?? requested; const result = await locateInspectionService({ document, origin: document.location.origin, headers, credentials: credentialsFor(selected), ...(options.fetch ? { fetch: options.fetch } : {}), ...(selected ? { endpoint: selected } : {}), signal: abort.signal });
      if (disposed || generation !== epoch || abort.signal.aborted || document.location.href !== url) return;
      descriptor = result.state === "found" ? result.descriptor : undefined;
      state(result);
    } catch (error) { if (!disposed && generation === epoch && !abort.signal.aborted) failure(error); } finally { if (generation === epoch) { busy = false; publish(); } }
  }
  async function connect() {
    if (disposed || busy || submission?.state().pending || !descriptor) return;
    const chosen = descriptor;
    if (locked() && discovery && (chosen.endpoint !== discovery.endpoint || chosen.server.id !== discovery.server.id)) { message = "原请求属于原 endpoint/实例，请恢复原服务后核对。"; publish(); return; }
    const pinnedActor = locked() ? discovery?.actor.id : options.expectedActorId;
    admitted = false;
    connection?.abort();
    for (const listener of listeners) listener();
    const abort = new AbortController();
    connection = abort;
    const generation = ++epoch;
    url = document.location.href;
    busy = true;
    message = "";
    state({ state: "connecting" });
    try {
      // Load the public client only after discovery; admission never sends feedback.
      const module = await import("@dancingai/api/feedback");
      if (disposed || generation !== epoch || abort.signal.aborted) return;
      const connected = await module.openFeedbackClient({
        endpoint: chosen.endpoint,
        serverId: chosen.server.id,
        ...(pinnedActor === undefined ? {} : { expectedActorId: pinnedActor }),
        headers,
        credentials: credentialsFor(chosen.endpoint),
        ...(options.fetch ? { fetch: options.fetch } : {}),
        signal: abort.signal,
        onAccessError(error: ServiceConnectionError) { if (generation === epoch) { withdraw("服务准入已撤回；原文字和请求保留。"); failure(error); } },
      });
      if (disposed || generation !== epoch || abort.signal.aborted || document.location.href !== url) return;
      if (connected.discovery.profile !== chosen.profile || connected.discovery.endpoint !== chosen.endpoint) throw new ServiceConnectionError(409, "service-profile-changed");
      if (locked() && discovery && connected.discovery.actor.id !== discovery.actor.id) throw new ServiceConnectionError(409, "actor-identity-changed");
      // A settled destination is not authority for a different service or host actor.
      // Keep the local idea, but require a fresh space choice and a new scoped journal.
      // Unresolved attempts take the pinned/rejected branches above instead.
      if (!locked() && discovery && (connected.discovery.endpoint !== discovery.endpoint || connected.discovery.server.id !== discovery.server.id || connected.discovery.actor.id !== discovery.actor.id || connected.discovery.profile !== discovery.profile)) {
        releaseSubmission?.();
        releaseSubmission = undefined;
        submission?.dispose();
        submission = undefined;
        spaceId = "";
        retainedSpaces = [];
      }
      client = connected;
      discovery = structuredClone(connected.discovery);
      admitted = true;
      if (spaceId && !discovery.spaces.some((space) => space.id === spaceId)) { withdraw("原反馈空间不再获准；原请求保留。"); return; }
      // A reload must expose an original journal before offering a new destination.
      // Reuse its reader/validation rather than inventing another storage format.
      const { createServiceSubmission: create } = await import("../controller.js");
      if (generation !== epoch || !current()) return;
      const retained = await Promise.all(discovery.spaces
        .map(async (space) => {
          const probe = create({ client: connected, isCurrent: current, subscribe: () => () => {} }, document, space.id, !host.submissionMemory, host.submissionMemory);
          try {await probe.ready; const state = probe.state(); return state.blocked || state.attempt && (!state.attempt.result || !terminal(state.attempt.result)) ? space.id : undefined;} finally {probe.dispose();}
        }));
      if (generation !== epoch || !current()) return;
      retainedSpaces = retained.filter((id): id is string => id !== undefined);
      if (!spaceId && retainedSpaces.length === 1) spaceId = retainedSpaces[0]!;
      if (!spaceId && options.spaceId && (!retainedSpaces.length || retainedSpaces.includes(options.spaceId))) {
        if (discovery.spaces.some((space) => space.id === options.spaceId)) spaceId = options.spaceId;
        else message = "配置的反馈空间当前不可用；正文保留，尚未发送。";
      }
      if (retainedSpaces.length && !retainedSpaces.includes(spaceId)) spaceId = "";
      if (!spaceId && !locked()) {
        const writable = discovery.spaces.filter(space => canUploadAttachment(connected, space.id));
        if(writable.length===1)spaceId=writable[0]!.id;
      }
      if (spaceId) await bindSpace(spaceId, true);
      const attempt = submission?.state().attempt;
      if (attempt && (!attempt.result || !terminal(attempt.result))) message = "有一条反馈的发送结果尚未确认，请核对。";
      if (generation === epoch && current()) state({ state: "connected", discovery });
    } catch (error) { if (!disposed && generation === epoch && !abort.signal.aborted) failure(error); } finally { if (generation === epoch) { busy = false; publish(); } }
  }
  async function bindSpace(value: string, reconnect = false) {
    if (!current() || !client || !discovery?.spaces.some((space) => space.id === value) || (!reconnect && busy)) return;
    if (journalLocked() && (!reconnect || value !== spaceId)) { message = "请先核对并确认原请求，不能切换空间。"; publish(); return; }
    if (retainedSpaces.length && !retainedSpaces.includes(value)) { message = "请先核对原空间的请求，再选择新的保存空间。"; publish(); return; }
    const originalClient = client, generation = epoch, wasBusy = busy;
    busy = true;
    publish();
    try {
      const { createServiceSubmission: create } = await import("../controller.js");
      if (!current() || generation !== epoch || client !== originalClient) return;
      const next = create({ client: originalClient, isCurrent: () => current() && client === originalClient, subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; } }, document, value, !host.submissionMemory, host.submissionMemory);
      releaseSubmission?.();
      submission?.dispose();
      submission = next;
      spaceId = value;
      releaseSubmission = next.subscribe(publish);
      await next.ready;
      message = "";
    } finally { if (generation === epoch) { busy = wasBusy; publish(); } }
  }
  async function submitMany(contents: PromptContent[]): Promise<CompositionSubmitResult> {
    if (!current() || busy || !client) return {state: 'failed', message: '反馈连接尚未就绪；草稿保留。'};
    if (!spaceId && !locked()) {
      const spaces = discovery?.spaces.filter(space => canUploadAttachment(client!, space.id)) ?? [];
      const selected = options.spaceId ? spaces.find(space => space.id === options.spaceId) : spaces.length === 1 ? spaces[0] : undefined;
      if (selected) await bindSpace(selected.id);
    }
    const original = submission, originalClient = client, generation = epoch;
    if (!original || !originalClient || !canUploadAttachment(originalClient, spaceId)) return {state: 'failed', message: '尚未确定允许提交和上传的反馈空间；草稿保留。'};
    busy = true; message = ''; publish();
    try {
      const fresh = await originalClient.discover();
      if (!current() || generation !== epoch || original !== submission || !discovery ||
        fresh.endpoint !== discovery.endpoint || fresh.server.id !== discovery.server.id || fresh.actor.id !== discovery.actor.id || fresh.profile !== discovery.profile) {
        return {state: 'failed', message: '反馈服务或身份已变化；草稿保留。'};
      }
      discovery = structuredClone(fresh);
      const selected = fresh.spaces.find(space => space.id === spaceId);
      if (!selected) withdraw('原反馈空间已失效；草稿保留。');
      if (!selected?.capabilities.create || !selected.capabilities.attachmentUpload)
        return {state: 'failed', message: '当前空间不允许提交和上传。'};
      const result = await original.submitMany(contents);
      if (terminal(result)) retainedSpaces = retainedSpaces.filter(value => value !== spaceId);
      if (result.state !== 'saved' && !original.state().attempt) message = result.message;
      return result;
    } catch (error) {
      const message = error instanceof ServiceConnectionError && [401, 403, 404].includes(error.status)
        ? '当前身份无法提交到原项目，请检查反馈连接。草稿保留。'
        : error instanceof Error ? error.message : String(error);
      return {state: 'failed', message};
    }
    finally {if (generation === epoch) {busy = false; publish();}}
  }
  async function recover(content: PromptContent): Promise<CompositionSubmitResult> {
    if (!current() || busy || !submission || submission.state().pending) return {state: 'unknown', message: '请恢复原连接后核对原请求。'};
    const generation = epoch;
    busy = true;
    message = "";
    publish();
    try {
      const result = await submission.recover(content);
      if (terminal(result)) retainedSpaces = retainedSpaces.filter((value) => value !== spaceId);
      return result;
    } catch (error) {return {state: 'unknown', message: String(error)};} finally { if (generation === epoch) { busy = false; publish(); } }
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    clearTimeout(expiryTimer);
    admitted = false;
    epoch++;
    connection?.abort();
    for (const listener of listeners) listener();
    releaseSubmission?.();
    releaseAccountSession?.();
    submission?.dispose();
    listeners.clear();
    guard();
    host.signal.removeEventListener("abort", dispose);
  }
  async function refreshConnection(endpoint?: string, token?: string, remember = false) {
    if (token !== undefined) {
      if (!endpoint || !addressedProject(endpoint) || options.token || options.headers) throw Error('令牌只能用于明确的项目地址。');
      const selected = parseServiceEndpoint(endpoint).url;
      if (busy || locked() && selected !== selectedEndpoint) throw Error('请先核对原项目的请求。');
      if (remember && selected !== options.endpoint) throw Error('只能为此页面配置的项目保持连接。');
      if (remember && (options.fetch || options.expectedActorId || options.credentials && options.credentials !== 'omit')) throw Error('此连接由宿主管理。');
      const generation = epoch;
      if (grant) clearGrant();
      if (remember) {
        busy = true; publish();
        try {
          // Older services and restricted browser storage still allow a normal connection.
          const issued = await sessions.issue(selected,token,host.signal).catch(() => undefined);
          if (disposed || generation !== epoch) {
            if (issued) {sessions.forget(selected); await sessions.revoke(selected,issued.token);}
            return;
          }
          if (issued) {grant = issued; token = issued.token; watchExpiry();}
        } finally {if (!disposed && generation === epoch) {busy = false; publish();}}
      }
      rejectedToken = false;
      selectedEndpoint = selected;
      headers.set('authorization', 'Bearer ' + token);
    }
    manuallyDisconnected = false;
    if (usesAccount(endpoint) && accountSession?.getSnapshot() === undefined) return;
    if (token === undefined && endpoint !== undefined && current() && location.state === 'connected' && parseServiceEndpoint(endpoint).url === discovery?.endpoint) return;
    await refresh(endpoint);
    if (options.autoConnect !== false && location.state === "found" && !disposed) await connect();
  }
  watchExpiry();
  function recheckAccount(reason: string) {
    if (!usesAccount()) return false;
    if (!disposed && !manuallyDisconnected) {
      accountRefreshPending = true;
      withdraw(reason);
    }
    return true;
  }
  const releaseAccountSession = accountSession?.subscribe(() => recheckAccount('账户会话已变化，正在重新检查反馈连接。'));
  host.signal.addEventListener("abort", dispose, { once: true });
  if (host.signal.aborted) dispose();
  else if (initiallyDisconnected) state({ state: "disconnected" }); else { publish(); void refreshConnection(); }
  const connectedClient = () => current() && location.state === 'connected' ? client : undefined;
  const publishMaterials = createMaterialPublisher(document, connectedClient, () => spaceId);
  const retainContext = createContextRetention(createMaterialUploader(document, connectedClient, () => spaceId));
  return {
    referenceScope() {
      const target = submission;
      const live = () => !!target && target === submission && !!connectedClient() && !locked() && !busy;
      return live() ? live : undefined;
    },
    async retain(capture, signal) {
      const original = client, admission = discovery, generation = epoch, lifetime = connection?.signal;
      if (!current() || !admission?.endpoint || !admission.spaces.some(space => space.id === spaceId && space.capabilities.create) || !lifetime) throw Error('请先连接可提交的项目。');
      const destination = spaceId, combined = AbortSignal.any([signal, lifetime]);
      const contextClient = createContextClient({endpoint: admission.endpoint, headers: new Headers(headers), credentials: credentialsFor(admission.endpoint),
        ...(options.fetch ? {fetch: options.fetch} : {}), expectedActorId: admission.actor.id, signal: combined});
      const retained = await retainContext(capture, {client: contextClient, signal: combined,
        binding: JSON.stringify([admission.endpoint, admission.server.id, admission.actor.id, destination]),
        current: () => current() && original === client && generation === epoch && destination === spaceId});
      if (!current() || original !== client || generation !== epoch) throw Error('原项目连接已变化。');
      if (retained.result.state !== 'saved') return retained.result;
      if (retained.readUrl) return {...retained.result, reference: {...retained.result.reference, readUrl: retained.readUrl}};
      return {...retained.result, reference: {...retained.result.reference, service: {serverId: admission.server.id, spaceId}}};
    },
    configuration() {
      const endpoint = selectedEndpoint ?? discovery?.endpoint ?? descriptor?.endpoint ?? '';
      const project = !!endpoint && !!addressedProject(endpoint);
      let projectAccess: import('./contracts.js').FeedbackConnectionState['projectAccess'];
      if (project && !usesAccount()) {
        if (location.state === 'unauthorized') projectAccess = location.status === 403 ? 'forbidden' : rejectedToken ? 'invalid-token' : 'missing-token';
        else if (location.state === 'disconnected' && !headers.has('authorization')) projectAccess = rejectedToken ? 'invalid-token' : 'missing-token';
        else if (location.state === 'connected' && discovery?.project && (!discovery.project.capabilities.create || !discovery.project.capabilities.read)) projectAccess = 'insufficient-access';
      }
      return {...(rememberEndpoint && !accountSession ? {rememberEndpoint} : {}),...(grant ? {sessionExpires:grant.expires} : {}),status:location.state,endpoint,project,spaceId,
        ...(projectAccess ? {projectAccess} : {}),
        spaces:discovery?.spaces.filter(space=>retainedSpaces.length ? retainedSpaces.includes(space.id) : space.capabilities.create && space.capabilities.attachmentUpload).map(space=>({id:space.id,name:space.name}))??[],busy,locked:locked(),message};
    },
    async selectSpace(id:string){
      if(!current()||!discovery?.spaces.some(space=>space.id===id&&(space.capabilities.create && space.capabilities.attachmentUpload || retainedSpaces.includes(id))))throw Error('请先连接反馈服务并选择可用空间。');
      if(busy||journalLocked()||(retainedSpaces.length&&!retainedSpaces.includes(id)))throw Error('请先等待当前操作或核对原请求，再切换空间。');
      await bindSpace(id);publish();
    },
    history() {
      if (!current() || location.state !== 'connected' || !client || !discovery) return undefined;
      const destination = spaceId || options.spaceId || (discovery.spaces.length === 1 ? discovery.spaces[0]!.id : '');
      if (!destination || !discovery.spaces.some(space => space.id === destination)) return undefined;
      const originalClient = client, generation = epoch, originalSpace = spaceId;
      const managementUrl = options.managementUrl ?? new URL(createServiceLayout(discovery.endpoint!).uiPath, discovery.endpoint!).href;
      return createMessageHistory(originalClient, destination, () => current() && location.state === 'connected' && epoch === generation && client === originalClient && spaceId === originalSpace, new URL(managementUrl, document.URL).href);
    },
    publishMaterials,
    parked: () => submission?.parked,
    async park() {
      const original = submission, originalSpace = spaceId;
      if (!original || !await original.park()) return false;
      retainedSpaces = retainedSpaces.filter(value => value !== originalSpace);
      message = '';
      publish();
      return true;
    },
    original() {const attempt = submission?.state().attempt; return attempt ? structuredClone({content: attempt.content, ...(attempt.contents ? {contents: attempt.contents} : {}), ...(attempt.result ? {result: attempt.result} : {})}) : undefined;},
    savedFeedbackUrl(result) {
      if (!discovery?.endpoint || !('serverId' in result) || !('receipt' in result) ||
          result.serverId !== discovery.server.id || result.spaceId !== spaceId || result.receipt.state !== 'returned' ||
          !result.receipt.result.ok || result.receipt.result.value.state !== 'complete' ||
          submission?.state().attempt?.original.requestId !== result.receipt.originalRequest.requestId) return;
      const feedback = result.receipt.result.value.steps.find(step => step.kind === 'annotation' && step.effect === 'saved');
      if (!feedback) return;
      const url = new URL(createServiceLayout(discovery.endpoint).uiPath, discovery.endpoint);
      url.hash = '/feedback?' + new URLSearchParams({space: spaceId, collection: 'annotations', feedback: feedback.address});
      return url.href;
    },
    refreshAccountAfterNavigation: () => recheckAccount('页面已变化，正在重新检查反馈连接。'),
    client: () => current() && location.state === 'connected' ? client : undefined,
    isConnected: () => current() && location.state === "connected",
    submit: (content) => submitMany([content]),
    submitMany,
    recover,
    refresh: refreshConnection,
    async check(endpoint, token) {
      const selected = parseServiceEndpoint(endpoint).url;
      const auth = new Headers();
      if (token) auth.set('authorization','Bearer ' + token);
      else if (selected === selectedEndpoint && headers.has('authorization')) auth.set('authorization',headers.get('authorization')!);
      return checkProject(selected, auth, document.location.origin, host.signal, accountSession ? credentialsFor(selected, auth) : 'omit');
    },
    async forgetSession() {
      const previous = grant, endpoint = selectedEndpoint;
      if (previous || !options.token && !options.headers) clearGrant();
      rejectedToken = false;
      manuallyDisconnected = true;
      withdraw('反馈服务已断开；原请求保留。');
      if (previous && endpoint) await sessions.revoke(endpoint, previous.token);
    },
    state: () => structuredClone(location),
    disconnect() {manuallyDisconnected = true; withdraw("反馈服务已断开；原请求保留。");},
    dispose,
  };
}
