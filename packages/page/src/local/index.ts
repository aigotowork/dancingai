/** @aiPurpose Expose the one genuine local Page per Document with independently releasable leases. */
import {origins} from '../frames/protocol.js';
import {mountFrameWorkspace} from '../frames/workspace.js';
import {installFramePage} from '../frames/install.js';
import {createLocalPageWorkspace} from './workspace.js';
import type {LocalInspectionPageMount, MountLocalInspectionPageOptions} from './contracts.js';
export type {LocalInspectionPageMount, MountLocalInspectionPageOptions, InspectionPageEnhancement, InspectionPageEnhancementHost, InspectionFeedbackServiceOptions, InspectionServiceState} from './contracts.js';

const slot = Symbol.for('@dancingai/inspection-page/local/1');
interface PageOwner {
  readonly options: MountLocalInspectionPageOptions;
  readonly workspace: ReturnType<typeof createLocalPageWorkspace>;
  leases: number;
  ended: boolean;
  end(): void;
}

/** @aiPurpose Mount or borrow local HTML feedback. @aiUsage No Runtime/socket; optional bounded HTTP discovery/admission never blocks local ready. */
export function mountLocalInspectionPage(options: MountLocalInspectionPageOptions = {}): LocalInspectionPageMount {
  const document = options.document ?? options.parent?.ownerDocument ?? globalThis.document;
  const view = document?.defaultView;
  if (!view || view.document !== document || !(/^https?:$/.test(view.location.protocol) || view.parent !== view && /^(about:blank|about:srcdoc|blob:)/.test(view.location.href))) throw TypeError('Local Inspection requires the actual HTTP(S) or embedded Document.');
  if (options.frames !== false) {origins(view.origin, options.frames?.allowedParentOrigins); origins(view.origin, options.frames?.allowedChildOrigins);}
  const parent = options.parent ?? document.body;
  if (!parent || parent.ownerDocument !== document || !parent.isConnected) throw TypeError('Local Inspection requires a connected parent in its Document.');
  let owner = Reflect.get(document, slot) as PageOwner | undefined;
  if (owner?.ended) owner = undefined;
  if (owner) {
    if (options.react !== undefined && options.react !== owner.options.react ||
      options.parent && options.parent !== (owner.options.parent ?? document.body) ||
      options.persistence && options.persistence !== owner.options.persistence || options.ideas && options.ideas !== owner.options.ideas ||
      options.service !== undefined && options.service !== owner.options.service) {
      throw Error('Inspection Page is already mounted with different local resources. Dispose its owning leases before replacement.');
    }
  } else {
    const workspace = createLocalPageWorkspace(document, options);
    const frames = mountFrameWorkspace(document, workspace, options.frames, child => installFramePage(child, options.service, options.frames));
    const events = new view.AbortController();
    const ended = (event: PageTransitionEvent) => {if (!event.persisted) entry.end();};
    const entry: PageOwner = {options, workspace, leases: 0, ended: false, end() {
      if (entry.ended) return; entry.ended = true; events.abort();
      try {frames.dispose(); workspace.dispose();} finally {if (Reflect.get(document, slot) === entry) Reflect.deleteProperty(document, slot);}
    }};
    owner = entry; Reflect.set(document, slot, entry); view.addEventListener('pagehide', ended, {signal: events.signal});
  }
  const original = owner; original.leases++;
  const releases: Array<() => void> = [];
  let disposed = false;
  function release() {
    if (disposed) return; disposed = true;
    for (const remove of releases.splice(0)) remove();
    original.leases--;
    // React StrictMode/HMR may reacquire in the same turn. Preserve the original editor/journal.
    queueMicrotask(() => {if (!original.leases) original.end();});
  }
  try {for (const enhancement of options.enhancements ?? []) releases.push(original.workspace.addEnhancement(enhancement));}
  catch (error) {release(); throw error;}
  if (options.initiallyOpen) original.workspace.open();
  return {
    element: original.workspace.element, suspend() {if (!disposed) original.workspace.suspend();}, ready: original.workspace.ready,
    open() {if (!disposed && !original.ended) original.workspace.open();},
    pick() {if (!disposed && !original.ended) original.workspace.pick();},
    addLocalCapture(capture) {return disposed || original.ended ? Promise.reject(Error('Inspection Page lease ended.')) : original.workspace.addLocalCapture(capture);},
    addEnhancement(enhancement) {
      if (disposed || original.ended) throw Error('Inspection Page lease ended.');
      const remove = original.workspace.addEnhancement(enhancement); releases.push(remove); return remove;
    },
    refreshService() {return disposed || original.ended ? Promise.resolve() : original.workspace.refreshService();},
    connectService(endpoint: string) {
      if (disposed || original.ended) return Promise.reject(Error('原工作区已结束。'));
      return original.workspace.connectService(endpoint);
    },
    disconnectService() {if (!disposed && !original.ended) original.workspace.disconnectService();},
    dispose: release,
  };
}

/** Explicit browser-host activation of the current local owner; never acquires a second lease. */
export function connectLocalInspectionService(document: Document, endpoint: string) {
  const owner = Reflect.get(document, slot) as PageOwner | undefined;
  if (!owner || owner.ended) throw Error('此工作区不支持直接切换反馈服务；请更新页面接入，或从宿主修改服务配置。');
  if (typeof owner.workspace.connectService !== 'function') throw Error('页面接入版本过旧，请更新接入并刷新页面。');
  return owner.workspace.connectService(endpoint);
}
