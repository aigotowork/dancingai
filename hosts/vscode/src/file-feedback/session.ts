/** @aiPurpose Owns a selected current-file Node child, independently correlated calls and bounded awaited shutdown. */
import { fork, type ChildProcess } from 'node:child_process';
import { isAbsolute } from 'node:path';
import { desktopProcessEnvironment, probeDesktopRuntime } from '../desktop/runtime-policy.js';
import { checkMessage, FILE_LIMITS, FILE_PROGRESS_LIMITS, type FileCalls, type FileResponse, type FileConnection, type FileProgress } from './protocol.js';
import {validProgress} from './progress.js';
import type {DisplayQuery} from './reading-presentation.js';
import type { FileFeedbackWorkspace } from '@dancingai/feedback/storage/files';
import type {ReviewPreferences} from './settings/preferences.js';

/** @aiPurpose Observe process and operation diagnostics without logging request bodies. @aiUsage The native host persists these events in its Output log. */
export type FileFeedbackLog = (event: string, detail: Record<string, unknown>) => void;
type Pending = { id: number; operation: string; started: number; resolve(value: unknown): void; reject(reason: Error): void; timer: NodeJS.Timeout;
  progress?: {frame: FileProgress; receivedAt: string}; discarded: number; progressTimes: number[] };

/** @aiPurpose Provides the finite owned-child lifecycle. @aiUsage Open only with a validated host runtime and trusted local scope; close is idempotent and awaits process exit. */
export class FileFeedbackSession {
  readonly connection: Promise<FileConnection>;
  get workspace(): Promise<FileFeedbackWorkspace> {
    return this.connection.then(value => { if (value.configuration.state !== 'valid') throw new Error(value.configuration.diagnostic); return value.configuration.workspace; });
  }
  private readonly exit: Promise<{ code: number | null; signal: NodeJS.Signals | null }>;
  private readonly pending = new Map<number, Pending>();
  private serial = 0;
  private stopped = false;
  private exited = false;
  private failure: Error | undefined;
  private stderr = '';
  get available(): boolean { return !this.stopped && !this.closing && this.child.connected; }
  get hasExited(): boolean { return this.exited; }
  private closing: Promise<void> | undefined;
  private readonly active = new Map<number, Promise<unknown>>();
  private lastObservedAcceptedReceipt?: {contextId: string; epoch: string; generation: number; completedAt: string};
  private constructor(private readonly child: ChildProcess, private readonly preferences: () => ReviewPreferences, private readonly logger: FileFeedbackLog) {
    this.exit = new Promise(resolve => {
      child.once('exit', (code, signal) => { this.exited = true; this.log('child.exit', {pid: child.pid, code, signal, cause: this.failure?.message, stderr: this.stderr}); this.fail(new Error(`评论进程已退出（code=${code}, signal=${signal ?? 'none'}）。详情见“输出 → iComment”。`)); resolve({ code, signal }); });
      child.once('error', error => { this.log('child.error', {pid: child.pid, error: error.message}); this.fail(error); if (!child.pid) {this.exited = true; resolve({ code: null, signal: null });} });
    });
    child.stderr?.setEncoding('utf8').on('data', (text: string) => this.receiveStderr(text));
    child.stdout?.on('data', bytes => this.log('child.stdout', {pid: child.pid, text: String(bytes).slice(-4096)}));
    child.on('message', message => this.receive(message));
    child.once('disconnect', () => { if (!this.closing || this.pending.size) this.fail(new Error('评论进程连接已断开；读取可重试，已派发的写入请先检查原记录。详情见“输出 → iComment”。')); });
    this.connection = this.waitFor<FileConnection>(0, 'connect');
    this.active.set(0, this.connection);
    void this.connection.then(() => this.active.delete(0), () => this.active.delete(0));
  }
  static async open(runtime: string, selection: string, preferences: () => ReviewPreferences = () => ({}), log: FileFeedbackLog = () => undefined): Promise<FileFeedbackSession> {
    if (!isAbsolute(runtime) || !isAbsolute(selection)) throw new Error('An absolute standalone Node executable and local workspace path are required.');
    const executable = await probeDesktopRuntime(runtime, FILE_LIMITS.requestMs);
    const child = fork(new URL('./child.js', import.meta.url), [selection], { execPath: executable, execArgv: [], env: desktopProcessEnvironment(), serialization: 'json', stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
    const session = new FileFeedbackSession(child, preferences, log);
    session.log('child.start', {pid: child.pid, executable, root: selection});
    try { await session.connection; return session; }
    catch (error) { await session.close().catch(() => undefined); throw error; }
  }
  call<K extends keyof FileCalls>(operation: K, input: FileCalls[K]['input']): Promise<FileCalls[K]['output']> {
    if (this.stopped || this.closing) return Promise.reject(new Error('Current-file session is closed. Select the workspace again explicitly.'));
    return this.dispatch(operation, input);
  }
  close(): Promise<void> {
    if (this.closing) return this.closing;
    const writes = [...this.pending.values()].filter(pending => ['create', 'status', 'configurationUpdate'].includes(pending.operation))
      .map(pending => this.active.get(pending.id)!);
    this.closing = (async () => {
      // Writes retain their original settlement even when a parallel index read is cancelled.
      if (writes.length) await Promise.allSettled(writes);
      if (this.pending.size) {
        this.fail(new Error('评审范围已关闭；原读取已取消。'));
        if (this.child.connected) this.child.disconnect();
      }
      if (this.child.connected && !this.stopped) await this.dispatch('close', undefined).catch(() => undefined);
      if (this.child.connected) this.child.disconnect();
      let exit = await bounded(this.exit, FILE_LIMITS.closeMs);
      if (!exit) { this.log('child.shutdownTimeout', {pid: this.child.pid, cause: this.failure?.message}); this.child.kill('SIGKILL'); exit = await bounded(this.exit, FILE_LIMITS.closeMs); throw new Error(`${exit ? '评论进程关闭超时，已确认终止。' : '评论进程关闭超时，尚未确认终止。'} ${this.failure?.message ?? ''} 详情见“输出 → iComment”。`); }
      if (exit.code !== 0 || exit.signal) throw new Error(`评论进程异常退出（code=${exit.code}, signal=${exit.signal ?? 'none'}）。${this.failure?.message ?? ''} 详情见“输出 → iComment”。`);
    })();
    return this.closing;
  }
  private dispatch<K extends keyof FileCalls>(operation: K, input: FileCalls[K]['input']): Promise<FileCalls[K]['output']> {
    const id = ++this.serial, message = { id, operation, ...(input === undefined ? {} : { input }), ...(operation !== 'close' ? {preferences: this.preferences()} : {}) };
    try { checkMessage(message); } catch (error) { return Promise.reject(error); }
    const target = input && typeof input === 'object' ? ('address' in input ? input.address : 'file' in input ? input.file : 'path' in input ? input.path : undefined) : undefined;
    this.log('request.start', {pid: this.child.pid, id, operation, target});
    const promise = this.waitFor<FileCalls[K]['output']>(id, operation);
    this.active.set(id, promise);
    void promise.then(() => this.active.delete(id), () => this.active.delete(id));
    this.child.send(message, error => { if (error) this.fail(error); });
    return promise;
  }
  private waitFor<T>(id: number, operation: string): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const started = Date.now();
      const timer = setTimeout(() => {
        const mutation = ['create', 'status', 'configurationUpdate'].includes(operation);
        const error = new Error(mutation ? `评论写入超时（${operation}），结果未确认，请先检查原记录，不要重复提交。详情见“输出 → iComment”。` : `读取超时（${operation}）；本次读取没有修改评论文件。可缩小扫描范围后刷新，详情见“输出 → iComment”。`);
        this.log('request.timeout', {pid: this.child.pid, id, operation, elapsedMs: Date.now() - started, ...this.attemptEvidence(this.pending.get(id))});
        this.fail(error); if (this.child.connected) this.child.disconnect();
      }, ['all', 'project', 'context', 'responses'].includes(operation) ? FILE_LIMITS.scanMs : FILE_LIMITS.requestMs);
      this.pending.set(id, { id, operation, started, timer, resolve: value => resolve(value as T), reject, discarded: 0, progressTimes: [] });
    });
  }
  private receive(value: unknown): void {
    if (value && typeof value === 'object' && 'kind' in value && value.kind === 'progress') {
      this.receiveProgress(value); return;
    }
    try {
      checkMessage(value);
      const response = value as FileResponse;
      if (!this.pending.has(response.id) || typeof response.ok !== 'boolean') throw new Error('Unexpected current-file child response.');
      const pending = this.pending.get(response.id)!; this.pending.delete(response.id); clearTimeout(pending.timer);
      this.log('request.finish', {pid: this.child.pid, id: pending.id, operation: pending.operation, elapsedMs: Date.now() - pending.started, ok: response.ok, ...(!response.ok ? {error: response.error} : {})});
      if (response.ok && response.value && typeof response.value === 'object') {
        const value = response.value as Record<string, unknown>;
        for (const key of ['result', 'record', 'embeddedResponses', ...(['all', 'responses'].includes(pending.operation) ? ['all'] : [])]) {
          const result = (key === 'all' ? value : value[key]) as DisplayQuery<unknown> | undefined;
          if (result && !('error' in result)) for (const {receipt} of result.observations ?? []) {
            const {contextId, epoch, generation, completedAt} = receipt;
            if (!this.lastObservedAcceptedReceipt || this.lastObservedAcceptedReceipt.contextId !== contextId
              || this.lastObservedAcceptedReceipt.epoch !== epoch || generation >= this.lastObservedAcceptedReceipt.generation) this.lastObservedAcceptedReceipt = {contextId, epoch, generation, completedAt};
          }
          if (result) this.log('query.result', {id: pending.id, part: key, ...('error' in result ? {error: result.error} : {items: result.items.length, complete: result.coverage.complete, truncated: result.coverage.truncated, observations: result.observations, presentation: result.presentation, diagnosticCount: result.evidence.diagnostics.total, diagnosticCodes: result.diagnostics.map(item => item.code)})});
        }
      }
      if (response.ok) pending.resolve(response.value); else pending.reject(new Error(response.error));
    } catch (error) { this.fail(error instanceof Error ? error : new Error(String(error))); }
  }
  private fail(error: Error): void {
    this.failure ??= error;
    this.stopped = true;
    for (const pending of this.pending.values()) { clearTimeout(pending.timer); this.log('request.failed', {pid: this.child.pid, id: pending.id, operation: pending.operation, elapsedMs: Date.now() - pending.started, error: error.message, ...this.attemptEvidence(pending)});
      pending.reject(['create', 'status', 'configurationUpdate'].includes(pending.operation) ? new Error(`${error.message} 已派发写入的结果未确认，请检查原记录，不要重复提交。`) : error);
    }
    this.pending.clear();
  }
  private receiveProgress(value: unknown): void {
    const id = value && typeof value === 'object' && 'id' in value ? value.id : undefined;
    const pending = typeof id === 'number' ? this.pending.get(id) : undefined;
    if (!pending || this.stopped) return;
    const discard = (): void => {pending.discarded = Math.min(Number.MAX_SAFE_INTEGER, pending.discarded + 1);};
    try {
      const candidate = value as Partial<FileProgress>, previous = pending.progress?.frame;
      if (candidate.id !== pending.id || previous && typeof candidate.seq === 'number' && candidate.seq <= previous.seq) {discard(); return;}
      const now = performance.now();
      pending.progressTimes = pending.progressTimes.filter(time => now - time < FILE_PROGRESS_LIMITS.windowMs);
      if (pending.progressTimes.length >= FILE_PROGRESS_LIMITS.perWindow || !validProgress(value)) {discard(); return;}
      const core = value.progress.progress, prior = previous?.progress.progress;
      if (previous && (value.suppressed < previous.suppressed || value.dropped < previous.dropped)
        || prior && (core.contextId !== prior.contextId || core.epoch !== prior.epoch || core.attempt < prior.attempt || core.attempt === prior.attempt && core.sequence <= prior.sequence)) {discard(); return;}
      pending.progressTimes.push(now);
      pending.progress = {frame: structuredClone(value), receivedAt: new Date().toISOString()};
      this.log('query.progress', {pid: this.child.pid, operation: pending.operation, ...pending.progress, discarded: pending.discarded});
    } catch {discard();}
  }
  private attemptEvidence(pending?: Pending): Record<string, unknown> {
    return {attemptedWork: pending?.progress ? {status: 'received', ...pending.progress, discarded: pending.discarded} : {status: 'unavailable', discarded: pending?.discarded ?? 0},
      lastObservedAcceptedReceipt: this.lastObservedAcceptedReceipt ?? null};
  }
  private receiveStderr(text: string): void {
    // Native chunks can coalesce several frames. Forward all of them; only the error tail is clipped.
    for (let start = 0; start < text.length;) {
      let end = Math.min(start + 16_384, text.length);
      if (splitsSurrogatePair(text, end)) end--;
      const part = text.slice(start, end), tail = this.stderr + part;
      let tailStart = Math.max(0, tail.length - 16_384);
      if (splitsSurrogatePair(tail, tailStart)) tailStart++;
      this.stderr = tail.slice(tailStart);
      this.log('child.stderr', {pid: this.child.pid, text: part});
      start = end;
    }
  }
  private log(event: string, detail: Record<string, unknown>): void {
    try {const result: unknown = this.logger(event, detail); if (result) void Promise.resolve(result).catch(() => undefined);} catch { /* Logs do not control the child or its business promises. */ }
  }
}
function splitsSurrogatePair(text: string, offset: number): boolean {
  const before = text.charCodeAt(offset - 1), after = text.charCodeAt(offset);
  return before >= 0xd800 && before <= 0xdbff && after >= 0xdc00 && after <= 0xdfff;
}
async function bounded<T>(promise: Promise<T>, timeout: number): Promise<T | undefined> {
  let timer: NodeJS.Timeout | undefined;
  try { return await Promise.race([promise, new Promise<undefined>(resolve => { timer = setTimeout(() => resolve(undefined), timeout); })]); }
  finally { clearTimeout(timer); }
}
