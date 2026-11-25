/** @aiPurpose Provide one no-build mount contract for script tags, page-world extensions and userscripts. */
import {readInspectionPage} from '@icomment/sources/browser/context';
import {allowFrameOrigins} from '../frames/workspace.js';
import {mountLocalInspectionPage, connectLocalInspectionService, type LocalInspectionPageMount} from '../local/index.js';
import {mountDancingAI} from '../react/dancingai-mount.js';
import {bindFeedbackSourceBuild} from '../service-feedback/source-positions.js';
import {sourceBuildSchema, type SourceBuild} from '@dancingai/api/feedback';
import {PAGE_CHECK_REQUEST, PAGE_CHECK_REPLY, addressedProject, parseServiceEndpoint} from '@dancingai/api/service';
export {markFeedbackSource} from '../service-feedback/source-positions.js';

export interface BrowserDancingAIOptions {
  /** Exact live Document, primarily for same-origin iframe installation. */
  document?: Document;
  frames?: false | import('../frames/protocol.js').InspectionFrameOptions;
  /** false starts without service discovery, submission or Runtime borrowing; explicit connectService can later enable HTTP feedback. */
  service?: false;
  /** A managed project endpoint uses project tokens unless a trusted same-origin host opts in to its account session. */
  endpoint?: string;
  feedbackToken?: string;
  /** Programmatic, first-party Workbench mount only. Never inherited by scripts or frames. */
  feedbackAccountSession?: import('../local/contracts.js').InspectionFeedbackServiceOptions['accountSession'];
  /** Exact project and deployed artifact build, as recorded by CI. */
  sourceBuild?: SourceBuild;
  /** auto borrows instrumented Runtime when available, otherwise offers HTML and read-only React observation. */
  mode?: 'auto' | 'html' | 'runtime';
  initiallyOpen?: boolean;
}
export interface BrowserDancingAIMount {
  readonly mode: 'local' | 'html' | 'runtime';
  readonly ready: Promise<void>;
  open(): void;
  pick(): void;
  suspend(): void;
  dispose(): void;
}
const slot = Symbol.for('@dancingai/browser-mount/v1');
interface Owner {key: string; token?: string; accountSession?: BrowserDancingAIOptions['feedbackAccountSession']; mode: 'local' | 'html' | 'runtime'; mount: LocalInspectionPageMount | ReturnType<typeof mountDancingAI>; releaseProbe: () => void; releaseSource: () => void; leases: number;}

/** @aiPurpose Lease one actual Page in the page's JS realm. @aiUsage mode runtime requires the existing early instrumentation; it never invents React/source evidence. */
export function mount(options: BrowserDancingAIOptions = {}): BrowserDancingAIMount {
  if (options.service === false && (options.endpoint || options.mode === 'runtime')) throw Error('Local-only mode cannot use an endpoint or remote Runtime.');
  const document = options.document ?? globalThis.document, view = document.defaultView!;
  const endpoint = new URL(options.endpoint ?? '/dancingai/', readInspectionPage(document).url).href;
  const hasRuntime = Boolean(Reflect.get(view, Symbol.for('@dancingai/component-runtime/v1')));
  const project = !!options.endpoint && !!addressedProject(endpoint);
  if (options.feedbackToken && (!project || options.service === false)) throw Error('A Feedback token requires an explicit managed project endpoint.');
  if (options.feedbackAccountSession && (!project || new URL(endpoint).origin !== document.location.origin || options.feedbackToken)) throw Error('Account feedback requires a same-origin managed project and no explicit token.');
  const mode = options.service !== false && (options.mode === 'runtime' || options.mode !== 'html' && hasRuntime && !project) ? 'runtime' : options.mode==='html'?'html':'local';
  if (project && mode === 'runtime') throw Error('Managed Feedback and authenticated Runtime must be connected independently.');
  if (mode === 'runtime' && !hasRuntime) throw Error('React Runtime is unavailable: install early framework instrumentation or select HTML mode.');
  const build = options.sourceBuild && sourceBuildSchema.parse(options.sourceBuild);
  const key = JSON.stringify({endpoint: options.service === false ? null : endpoint, mode, build});
  let owner = Reflect.get(document, slot) as Owner | undefined;
  if (owner && (owner.key !== key || owner.token !== options.feedbackToken || owner.accountSession !== options.feedbackAccountSession)) throw Error('DancingAI is already mounted with another endpoint, credential or mode; dispose existing leases first.');
  if (!owner) {
    const service = options.service === false ? false : {endpoint, ...(project ? {credentials: 'omit' as const} : {}), ...(options.feedbackToken ? {token: options.feedbackToken} : {}), ...(options.feedbackAccountSession ? {accountSession: options.feedbackAccountSession} : {})};
    const mounted = mode === 'runtime' ? mountDancingAI({document, ...(options.endpoint ? {endpoint} : {}), frames: options.frames}) : mountLocalInspectionPage({document, frames: options.frames,...(options.mode==='html'?{react:false}:{}),service, ...(options.initiallyOpen ? {initiallyOpen: true} : {})});
    if (mode === 'runtime' && options.initiallyOpen) mounted.open();
    const probe = new AbortController();
    if (project) void mounted.ready.then(() => {
      view.addEventListener('message', event => {
        const data = event.data;
        if (event.origin !== new URL(endpoint).origin || !event.source || data?.type !== PAGE_CHECK_REQUEST ||
          typeof data.id !== 'string' || data.id.length > 64) return;
        (event.source as WindowProxy).postMessage({type: PAGE_CHECK_REPLY, id:data.id, matches:data.endpoint === endpoint && data.target === document.URL}, event.origin);
      }, {signal:probe.signal});
    }, () => {});
    owner = {key, mode, mount: mounted, releaseProbe: () => probe.abort(), releaseSource: bindFeedbackSourceBuild(document, build, project ? parseServiceEndpoint(endpoint).url : undefined), leases: 0, ...(options.feedbackToken ? {token: options.feedbackToken} : {}), accountSession: options.feedbackAccountSession}; Reflect.set(document, slot, owner);
  }
  const entry = owner; entry.leases++; let disposed = false;
  const ready = entry.mount.ready.then(() => undefined);
  return {mode, ready, pick() {if (!disposed) entry.mount.pick();}, suspend() {if (!disposed) entry.mount.suspend();}, open() {if (!disposed) entry.mount.open();}, dispose() {
    if (disposed) return; disposed = true;
    if (--entry.leases === 0) {try {entry.mount.dispose();} finally {entry.releaseProbe(); entry.releaseSource(); if (Reflect.get(document, slot) === entry) Reflect.deleteProperty(document, slot);}}
  }};
}

/** @aiPurpose Inject the same hosted artifact into the page realm; extensions must separately meet their platform's execution/CSP rules. */
export function inject(options: BrowserDancingAIOptions & {src: string; nonce?: string}): Promise<HTMLScriptElement> {
  if (options.feedbackAccountSession) return Promise.reject(Error('Account feedback is only available to a trusted same-origin mount.'));
  if (options.feedbackToken) return Promise.reject(Error('Use mount() or the feedback connection dialog to supply a project token.'));
  if (options.service === false && (options.endpoint || options.mode === 'runtime')) return Promise.reject(Error('Local-only mode cannot use an endpoint or remote Runtime.'));
  const document = options.document ?? globalThis.document;
  const existing = document.querySelector<HTMLScriptElement>('script[data-dancingai-loader]');
  if (existing) return Promise.reject(Error('A DancingAI loader is already present; use its mount handle or remove it after disposal.'));
  const script = document.createElement('script'); script.src = new URL(options.src, readInspectionPage(document).url).href;
  script.dataset.dancingaiLoader = 'true';
  if (options.service === false) script.dataset.service = 'false';
  else script.dataset.endpoint = options.endpoint ?? '/dancingai/';
  if (options.sourceBuild) {const build = sourceBuildSchema.parse(options.sourceBuild); script.dataset.projectId = build.projectId; script.dataset.buildId = build.buildId;}
  if (options.frames === false) script.dataset.frames = 'false';
  else if (options.frames) {
    if (options.frames.allowedParentOrigins) script.dataset.allowedParentOrigins = JSON.stringify(options.frames.allowedParentOrigins);
    if (options.frames.allowedChildOrigins) script.dataset.allowedChildOrigins = JSON.stringify(options.frames.allowedChildOrigins);
  }
  script.dataset.mode = options.mode ?? 'auto'; if (options.initiallyOpen) script.dataset.open = 'true';
  if (options.nonce) script.nonce = options.nonce;
  return new Promise((resolve, reject) => {script.onload = () => resolve(script); script.onerror = () => {script.remove(); reject(Error('DancingAI script failed to load; check its URL and page CSP.'));};document.head.append(script);});
}

/** Allow exact frame origins after an explicit host or extension decision. */
export function connectFrames(allowedOrigins: readonly string[]) {allowFrameOrigins(globalThis.document, allowedOrigins);}

/** Explicitly connect the existing local workspace while retaining its observation, draft and resources.
 * A service-backed Runtime transport remains owned by its project and is never redirected here. */
export function connectService(endpoint: string) {
  return connectLocalInspectionService(globalThis.document, endpoint);
}
