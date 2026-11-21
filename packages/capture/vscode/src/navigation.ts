/** @aiPurpose Presents exact saved evidence and owns native current-buffer observations without business writes or canonical allocation. */
import { createHash, randomUUID } from 'node:crypto';
import type * as Vscode from 'vscode';
import { createGitHistoryView, gitHistoryComparison } from './git-history.js';
import { asByteDigest, asIsoDateTime, canonicalJson, parseContract, selectResolutionCandidate } from '@dancingai/feedback/history-model';
import type { FrozenAnnotation, JsonObject, JsonValue, ResourceId, Revision, SourceId, Target } from '@dancingai/feedback/history-model';
import { callClientQuery, parseAnnotationContext, parseEvidencePayload } from '@dancingai/feedback/clients';
import type { AnnotationContext, AnnotationEvidenceContext, CallOptions, EvidencePayload, ProjectClient, QueryResult } from '@dancingai/feedback/clients';
import { selectObservedCandidate } from '@icomment/sources';
import type { ObservedCandidateOpenRequest, SourceOpenOutcome, SourceOpenRequest, SourceResolution, SourceResolveRequest, SourceResult } from '@icomment/sources';

/** @aiPurpose Names only the existing public read capabilities used by history. @aiUsage Supply a bound Client or an explicitly labelled controlled reader; this is not a Product acquisition or complete Client. */
export type VscodeHistoryReader = Pick<ProjectClient, 'projectId' | 'readAnnotationContext' | 'readAnnotationEvidence'>;
/** @aiPurpose Keeps ordered metadata and read availability distinct. @aiUsage A metadata gap has no invented reference or payload; a failed query has no history value. */
export type VscodeHistory = { readonly context: AnnotationContext; readonly slots: ReadonlyArray<{ readonly metadata: AnnotationEvidenceContext; readonly payload?: EvidencePayload }>; readonly text: string; readonly scope: 'full' | 'fragment' };
/** @aiPurpose Associates borrowed exact reads with a single host session and explicit current documents. @aiUsage Product owns acquisition and session close; invalidate before switching projects and never infer resource IDs from paths. */
export type VscodeNavigationBinding = {
  readonly history: VscodeHistoryReader;
  readonly annotations?: Pick<ProjectClient, 'listAnnotations'>;
  readonly sourceId: SourceId;
  readonly invalidated: AbortSignal;
  readonly currentResources?: ReadonlyArray<{ readonly resourceId: ResourceId; readonly document: Vscode.TextDocument }>;
};
/** @aiPurpose Gives C04 and the native commands a shared history/current/candidate implementation. @aiUsage Close before replacing a project binding; source Open/Resolve accept only this instance's associations and retained observations. */
export interface VscodeNavigation {
  readonly available: boolean;
  openHistory(basis: FrozenAnnotation, options?: CallOptions): Promise<QueryResult<VscodeHistory>>;
  associateCurrentResource(basis?: FrozenAnnotation): Promise<SourceResult<{ readonly resourceId: ResourceId }>>;
  currentContext(resourceId: ResourceId): SourceResult<JsonObject>;
  resolve(request: SourceResolveRequest): Promise<SourceResult<SourceResolution>>;
  open(request: SourceOpenRequest): Promise<SourceResult<SourceOpenOutcome>>;
  chooseCandidate(basis: FrozenAnnotation): Promise<SourceResult<SourceOpenOutcome>>;
  releaseObservation(observationId: string): void;
  close(): Promise<void>;
}

const digest = (value: string | Uint8Array) => asByteDigest(`sha256:${createHash('sha256').update(value).digest('hex')}`);
const json = (value: unknown): string => canonicalJson(value as JsonValue);
const same = (left: unknown, right: unknown) => json(left) === json(right);
const invalid = (message: string): SourceResult<never> => ({ ok: false, error: { code: 'invalid-input', message } });
const cancelled = (): QueryResult<never> => ({ ok: false, error: { kind: 'client', code: 'cancelled', message: '历史读取已取消。' } });
const invalidRead = (message: string): QueryResult<never> => ({ ok: false, error: { kind: 'client', code: 'invalid-response', message } });
const outcome = (status: SourceOpenOutcome['status'], description: string, extra: Partial<SourceOpenOutcome> = {}): SourceResult<SourceOpenOutcome> => ({ ok: true, value: { status, description, ...extra } });
const expired = () => outcome('selection-expired', '原观察已过期或释放；请重新定位并明确选择。');

function freeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

function payloadText(payload: EvidencePayload): string {
  if (payload.status === 'unavailable' || payload.status === 'forbidden') return `${payload.status}：${payload.description}`;
  if (payload.status === 'available') {
    if (payload.content.kind === 'inline-text') return payload.content.text;
    if (payload.content.kind === 'structured') return JSON.stringify(payload.content.value, null, 2);
    return '外部证据：此只读视图不自动打开或获取外部 URI。';
  }
  if (payload.status !== 'bytes') return `${payload.status}：${payload.description}`;
  if (payload.manifest.representation.kind === 'binary') return `二进制证据：已核对 ${payload.bytes.byteLength} 字节；本视图不解释为文本。`;
  return new TextDecoder(payload.manifest.representation.encoding, { fatal: true, ignoreBOM: true }).decode(payload.bytes);
}

/** @aiPurpose Reads and verifies one frozen annotation without current fallback or Packet prerequisites. @aiUsage Keep the caller's query snapshot/cursor outside this exact-basis operation; return query/provider/integrity failure verbatim rather than converting it to a slot gap. */
export async function readAnnotationHistory(reader: VscodeHistoryReader, basis: FrozenAnnotation, options: CallOptions = {}): Promise<QueryResult<VscodeHistory>> {
  const fixed = Object.freeze({ ...basis });
  const context = await callClientQuery(() => reader.readAnnotationContext(fixed, options), value => parseAnnotationContext(fixed, structuredClone(value)), options);
  if (!context.ok) return context;
  if (context.value.annotation.projectId !== reader.projectId) return invalidRead('历史上下文不属于绑定项目。');
  freeze(context.value);
  const slots: Array<{ metadata: AnnotationEvidenceContext; payload?: EvidencePayload }> = [];
  const lines = ['iComment 当时记录的内容 — 只读', `annotation：${fixed.annotationId} / version：${fixed.version} / targetRevision：${fixed.targetRevisionId}`, `捕获时间：${context.value.target.revision.capturedAt}`, `原始坐标（属于捕获表示）：${JSON.stringify(context.value.annotation.target.selectors)}`, `当时正文：${context.value.annotation.body.text}`, `当时 workflow：${context.value.annotation.workflow}`, '此视图不包含当前 Thread；当前资源与候选是独立动作。', '原始字节按摘要校验；VSCode 文本视图可能统一换行，原表示见 manifest。'];
  let scope: 'full' | 'fragment' = 'fragment';
  for (const [index, metadata] of context.value.evidenceSlots.entries()) {
    if (options.signal?.aborted) return cancelled();
    if (metadata.status === 'gap') {
      slots.push({ metadata });
      lines.push('', `证据 ${index + 1} ${metadata.evidenceId}：metadata gap / ${metadata.error.code} / ${metadata.error.message}`);
      continue;
    }
    const { summary, revision, resource } = metadata;
    const ref = { evidenceId: summary.evidenceId, revisionId: summary.revisionId };
    lines.push('', `证据 ${index + 1} ${ref.evidenceId} / revision：${ref.revisionId} / resource：${resource.resourceId}`, `metadata available；捕获完整性：${summary.completeness}；捕获时间：${revision.capturedAt}`);
    if (summary.completeness === 'missing') {
      slots.push({ metadata });
      lines.push(`捕获时缺口：${summary.gap.description}`);
      continue;
    }
    const read = await callClientQuery(() => reader.readAnnotationEvidence({ basis: fixed, ref }, options), value => parseEvidencePayload(ref, value), options);
    if (!read.ok) return read;
    const payload = read.value;
    try {
      if (payload.status === 'bytes' && (digest(payload.bytes) !== payload.manifest.digest || payload.manifest.mediaType !== summary.mediaType || summary.digest !== undefined && payload.manifest.digest !== summary.digest)) return invalidRead('历史字节与 manifest/metadata 摘要或媒体类型不符。');
      if (payload.status === 'available' && payload.content.kind === 'inline-text' && summary.digest !== undefined && digest(payload.content.text) !== summary.digest) return invalidRead('历史 inline 文字与 metadata 摘要不符。');
      lines.push(`读取状态：${payload.status}${payload.status === 'bytes' ? `；manifest：${JSON.stringify(payload.manifest)}` : ''}`, payloadText(payload));
    } catch { return invalidRead('历史字节不是 manifest 声明的有效文本表示。'); }
    slots.push({ metadata, payload });
    const identity = context.value.target.revision.identity;
    const fullRef = identity.kind === 'file' ? identity.contentRef : identity.kind === 'snapshot' ? identity.snapshotRef : undefined;
    if ((payload.status === 'available' && payload.content.kind === 'inline-text' || payload.status === 'bytes' && payload.manifest.representation.kind === 'text') && summary.completeness === 'complete' && context.value.target.revision.availability === 'available' && fullRef && same(fullRef, ref)) scope = 'full';
  }
  if (options.signal?.aborted) return cancelled();
  if (gitHistoryComparison({ context: context.value, slots, text: '', scope }).status === 'complete') scope = 'full';
  lines.splice(3, 0, `历史表示：${scope}`);
  for (const gap of context.value.target.revision.gaps) lines.push(`版本缺口：${gap.description}`);
  return { ok: true, value: { context: context.value, slots, text: lines.join('\n'), scope } };
}

type Held = { readonly observation: SourceResolution; readonly target: Target; readonly original: Revision; readonly document: Vscode.TextDocument; readonly version: number; readonly text: string; readonly signature: string };
function signature(target: Target, original: Revision, observation: SourceResolution): string {
  return digest(json({ target, original, observation: { ...observation, candidateFacts: [...observation.candidateFacts].sort((a, b) => a.candidateKey.localeCompare(b.candidateKey)), revisionFacts: [...observation.revisionFacts].sort((a, b) => a.revisionKey.localeCompare(b.revisionKey)) } }));
}

/** @aiPurpose Binds native readonly presentation and retained observations to one borrowed project lifetime. @aiUsage Supply explicit current document associations; no source file, business method, provider or canonical allocator is used. */
export function createVscodeNavigation(api: typeof Vscode, binding: VscodeNavigationBinding): VscodeNavigation {
  const epoch = randomUUID();
  const scheme = `icomment-history-${epoch}`;
  const documents = new Map((binding.currentResources ?? []).map(value => [value.resourceId, { document: value.document, generation: 0 }]));
  if (documents.size !== (binding.currentResources ?? []).length) throw new TypeError('One explicit native document is required per resource association.');
  const views = new Map<string, VscodeHistory>();
  const observations = new Map<string, Held>();
  const released = new Map<string, Pick<Held, 'observation' | 'target' | 'original' | 'signature'>>(); // Expired claims retain no native document or buffer.
  const pending = new Set<AbortController>();
  const lifetime = new AbortController();
  let closed = false;
  let closePromise: Promise<void> | undefined;
  let sequence = 0;
  let associationSequence = 0;
  let associationAbort: AbortController | undefined;
  const documentClosures = new WeakMap<Vscode.TextDocument, number>();
  const registrations: Vscode.Disposable[] = [];
  const gitHistory = createGitHistoryView(api);
  const active = () => !closed && !binding.invalidated.aborted;
  const local = () => api.env.uiKind === api.UIKind.Desktop && !api.env.remoteName && api.workspace.isTrusted;
  const nativeDocument = (document: Vscode.TextDocument) => !document.isClosed && !document.uri.authority && ['file', 'untitled'].includes(document.uri.scheme);
  const ownedTabs = (uri?: string) => api.window.tabGroups.all.flatMap(group => group.tabs).filter(tab => tab.input instanceof api.TabInputText && tab.input.uri.scheme === scheme && (!uri || tab.input.uri.toString() === uri));
  async function closeTabs(uri?: string) { const tabs = ownedTabs(uri); if (tabs.length) await api.window.tabGroups.close(tabs, true); }
  function releaseObservation(id: string) {
    const held = observations.get(id);
    if (held) { released.set(id, { observation: held.observation, target: held.target, original: held.original, signature: held.signature }); observations.delete(id); }
  }
  function expireDocument(document: Vscode.TextDocument) { for (const [id, held] of observations) if (held.document === document) releaseObservation(id); }
  function closeDocument(document: Vscode.TextDocument) {
    documentClosures.set(document, (documentClosures.get(document) ?? 0) + 1);
    expireDocument(document);
    for (const [resourceId, association] of documents) if (association.document === document) documents.delete(resourceId);
  }
  function live(held: Held) { return active() && local() && nativeDocument(held.document) && documents.get(held.target.resourceId)?.document === held.document && held.document.version === held.version && held.document.getText() === held.text && observations.has(held.observation.observationId); }
  function currentContext(resourceId: ResourceId): SourceResult<JsonObject> {
    const association = documents.get(resourceId), document = association?.document;
    if (!active()) return { ok: false, error: { code: 'cancelled', message: '导航会话已结束。' } };
    if (!local() || !document || !nativeDocument(document)) return { ok: false, error: { code: 'unavailable', message: '没有明确关联的本机受信任当前文档。' } };
    return { ok: true, value: { session: epoch, sourceId: binding.sourceId, resourceId, uri: document.uri.toString(), documentVersion: document.version, associationGeneration: association!.generation } };
  }
  async function close(): Promise<void> {
    if (closePromise) return closePromise;
    closed = true;
    lifetime.abort();
    for (const abort of pending) abort.abort();
    pending.clear();
    for (const id of observations.keys()) releaseObservation(id);
    documents.clear();
    views.clear();
    binding.invalidated.removeEventListener('abort', invalidate);
    for (const registration of registrations) registration.dispose();
    closePromise = Promise.all([closeTabs(), gitHistory.close()]).then(() => {});
    return closePromise;
  }
  const invalidate = () => { void close(); };
  binding.invalidated.addEventListener('abort', invalidate, { once: true });
  registrations.push(api.workspace.registerTextDocumentContentProvider(scheme, { provideTextDocumentContent(uri) { return views.get(uri.toString())?.text ?? '此历史视图已释放。'; } }));
  registrations.push(api.workspace.onDidChangeTextDocument(event => expireDocument(event.document)), api.workspace.onDidCloseTextDocument(closeDocument));
  registrations.push(api.window.tabGroups.onDidChangeTabs(event => {
    for (const tab of event.closed) if (tab.input instanceof api.TabInputText) {
      const uri = tab.input.uri.toString();
      const view = views.get(uri);
      if (view) { views.delete(uri); for (const [id, held] of observations) if (same(held.target, view.context.annotation.target)) releaseObservation(id); }
      for (const document of api.workspace.textDocuments) if (document.uri.toString() === uri) closeDocument(document);
    }
  }));
  registrations.push(api.workspace.onDidChangeWorkspaceFolders(() => { void close(); }));
  if (binding.invalidated.aborted) void close();

  async function associateCurrentResource(input?: FrozenAnnotation): Promise<SourceResult<{ readonly resourceId: ResourceId }>> {
    const abort = new AbortController(), token = new api.CancellationTokenSource();
    associationAbort?.abort(); associationAbort = abort;
    const generation = ++associationSequence;
    const cancel = () => token.cancel();
    abort.signal.addEventListener('abort', cancel, { once: true });
    pending.add(abort);
    const current = () => active() && !abort.signal.aborted && generation === associationSequence;
    const stopped = (): SourceResult<never> => ({ ok: false, error: { code: 'cancelled', message: '原生资源关联已取消或被替换。' } });
    try {
      if (!current()) return stopped();
      if (!local()) return { ok: false, error: { code: 'unavailable', message: '资源关联需要受信任的本机桌面工作区。' } };
      let basis = input === undefined ? undefined : Object.freeze({ ...input });
      if (!basis) {
        if (!binding.annotations) return invalid('需要已保存批注的完整 basis，或绑定项目的批注查询能力。');
        let page: { snapshotId: string; cursor: string } | undefined;
        while (!basis) {
          const result = await binding.annotations.listAnnotations({ filter: {}, pageSize: 50, ...(page ? { page } : {}) }, { signal: abort.signal });
          if (!current()) return stopped();
          if (!result.ok) return { ok: false, error: { code: 'unavailable', message: json(result.error) } };
          const choices: Array<Vscode.QuickPickItem & { basis?: FrozenAnnotation }> = result.value.items.map(annotation => ({
            label: annotation.body.text || annotation.annotationId,
            description: `${annotation.annotationId} · v${annotation.version} · ${annotation.target.resourceId}`,
            basis: Object.freeze({ annotationId: annotation.annotationId, version: annotation.version, targetRevisionId: annotation.target.revisionId }),
          }));
          const more = result.value.nextCursor ? { label: '读取此查询快照的下一页' } : undefined;
          if (more) choices.push(more);
          const selected = await api.window.showQuickPick(choices, { title: '明确选择已保存批注的规范资源', ignoreFocusOut: true }, token.token);
          if (!current() || !selected) return stopped();
          if (!choices.includes(selected)) return invalid('批注选择不属于此查询快照。');
          if (selected === more) { page = { snapshotId: result.value.snapshotId, cursor: result.value.nextCursor! }; continue; }
          basis = selected.basis;
        }
      }
      const fixed = basis;
      const read = await callClientQuery(() => binding.history.readAnnotationContext(fixed, { signal: abort.signal }), value => parseAnnotationContext(fixed, structuredClone(value)), { signal: abort.signal });
      if (!current()) return stopped();
      if (!read.ok) return { ok: false, error: { code: 'invalid-input', message: json(read.error) } };
      const context = read.value, resourceId = context.annotation.target.resourceId;
      if (context.annotation.projectId !== binding.history.projectId || context.target.resource.projectId !== binding.history.projectId || context.target.resource.resourceId !== resourceId || context.target.revision.resourceId !== resourceId || context.target.revision.sourceId !== binding.sourceId) return invalid('原批注资源不属于当前项目/来源。');
      const choices = api.workspace.textDocuments.filter(nativeDocument).map(document => ({
        label: document.uri.path.split('/').at(-1) || document.uri.toString(),
        description: document.uri.toString(),
        document, closeVersion: documentClosures.get(document) ?? 0,
      }));
      const selected = await api.window.showQuickPick(choices, { title: `明确关联资源 ${resourceId}（仅当前会话，不修改历史）`, placeHolder: '请先打开需要关联的本机文件或未命名文档', ignoreFocusOut: true }, token.token);
      if (!current() || !selected) return stopped();
      if (!local() || !choices.includes(selected) || !nativeDocument(selected.document) || !api.workspace.textDocuments.includes(selected.document)) return invalid('所选目标不是可用的受信任本机文档。');
      if ((documentClosures.get(selected.document) ?? 0) !== selected.closeVersion) return stopped();
      for (const [id, held] of observations) if (held.target.resourceId === resourceId) releaseObservation(id);
      documents.set(resourceId, { document: selected.document, generation });
      return { ok: true, value: { resourceId } };
    } catch { return current() ? invalid('关联输入、历史读取或原生选择已不可用。') : stopped(); }
    finally { pending.delete(abort); abort.signal.removeEventListener('abort', cancel); token.dispose(); if (associationAbort === abort) associationAbort = undefined; }
  }

  async function openHistory(basis: FrozenAnnotation, options: CallOptions = {}): Promise<QueryResult<VscodeHistory>> {
    if (!active() || options.signal?.aborted) return cancelled();
    const abort = new AbortController();
    pending.add(abort);
    const cancel = () => abort.abort();
    options.signal?.addEventListener('abort', cancel, { once: true });
    try {
      const read = await readAnnotationHistory(binding.history, basis, { signal: abort.signal });
      if (!read.ok) return read;
      if (!active() || abort.signal.aborted) return cancelled();
      const uri = api.Uri.from({ scheme, path: `/history-${++sequence}.txt` });
      const key = uri.toString();
      views.set(key, read.value);
      try {
        const document = await api.workspace.openTextDocument(uri);
        if (!active() || abort.signal.aborted) { views.delete(key); return cancelled(); }
        await api.window.showTextDocument(document, { preview: false, preserveFocus: true, viewColumn: api.ViewColumn.Beside });
        if (!active() || abort.signal.aborted) { views.delete(key); await closeTabs(key); return cancelled(); }
        const comparison = await gitHistory.open(read.value);
        if (comparison.status === 'gap') void api.window.showWarningMessage(comparison.description);
        if (!active() || abort.signal.aborted) { views.delete(key); await closeTabs(key); return cancelled(); }
      } catch { views.delete(key); return invalidRead('无法呈现原生只读历史文档。'); }
      return read;
    } finally { options.signal?.removeEventListener('abort', cancel); pending.delete(abort); }
  }

  async function resolve(request: SourceResolveRequest): Promise<SourceResult<SourceResolution>> {
    if (request.signal?.aborted) return { ok: false, error: { code: 'cancelled', message: '定位已取消。' } };
    const target = parseContract('target', request.target), original = parseContract('revision', request.originalRevision);
    if (!target.ok || !original.ok || request.target.resourceId !== request.originalRevision.resourceId || request.target.revisionId !== request.originalRevision.revisionId) return invalid('原 target/revision 绑定无效。');
    if (request.originalRevision.sourceId !== binding.sourceId) return invalid('原版本不属于此导航来源。');
    if (request.representation.kind !== 'current') return { ok: false, error: { code: 'unsupported', message: '此定位器只观察明确的当前原生文档；历史由精确读取呈现。' } };
    const context = currentContext(request.target.resourceId);
    if (!context.ok) return context;
    if (!same(request.representation.context, context.value)) return { ok: false, error: { code: 'context-changed', message: '请求的文档/会话版本已改变。' } };
    const document = documents.get(request.target.resourceId)!.document;
    const text = document.getText();
    if (Buffer.byteLength(text, 'utf8') > 1024 * 1024) return { ok: false, error: { code: 'unsupported', message: '当前文档超过本机定位的 1 MiB 预算。' } };
    const quote = request.target.selectors.find(selector => selector.type === 'text-quote');
    if (request.target.kind !== 'whole-resource' && (!['text', 'diff'].includes(request.target.kind) || !quote?.exact)) return { ok: false, error: { code: 'unsupported', message: '当前定位需要非空 text/diff quote 或 whole-resource；不使用另一侧同一行号。' } };
    const positions: Array<[number, number]> = [];
    if (request.target.kind === 'whole-resource') positions.push([0, text.length]);
    else if (quote) for (let offset = 0; offset <= text.length;) {
      const start = text.indexOf(quote.exact, offset);
      if (start < 0) break;
      const end = start + quote.exact.length;
      if ((!quote.prefix || text.slice(Math.max(0, start - quote.prefix.length), start) === quote.prefix) && (!quote.suffix || text.slice(end, end + quote.suffix.length) === quote.suffix)) positions.push([start, end]);
      if (positions.length > 128) return { ok: false, error: { code: 'unsupported', message: '候选超过 128 个；请缩小或更新明确的目标。' } };
      offset = start + 1;
    }
    if (observations.size + released.size >= 256) return { ok: false, error: { code: 'unavailable', message: '本会话观察预算已满；请关闭并重新绑定导航会话。' } };
    const observedAt = asIsoDateTime(new Date().toISOString());
    const observation: SourceResolution = freeze({
      observationId: randomUUID(), targetId: request.target.targetId, status: positions.length > 1 ? 'ambiguous' : positions.length ? 'candidate' : 'not-found', observedAt,
      revisionFacts: [{ revisionKey: 'current-buffer', capturedAt: observedAt, identity: { kind: 'snapshot', snapshotEvidenceKey: 'observed-buffer', mediaType: 'text/plain' }, availability: 'available', gaps: [], contentDigest: digest(text), sizeBytes: Buffer.byteLength(text, 'utf8') }],
      candidateFacts: positions.map(([start, end]) => ({ candidateKey: `range-${start}-${end}`, revisionKey: 'current-buffer', label: `${document.uri.path.split('/').at(-1)}:${document.positionAt(start).line + 1}:${document.positionAt(start).character + 1} [${start},${end})`, locators: [{ type: 'text-position', start, end, unit: 'utf16' }], reasons: [{ selectorType: 'text-position', reason: request.target.kind === 'whole-resource' ? '明确的当前全文范围' : '原 quote 与记录的上下文在当前 buffer 中匹配' }] })),
      validity: { provider: 'vscode', version: '1', context: { ...context.value, dirty: document.isDirty, contentDigest: digest(text) } },
    });
    const fixedTarget = freeze(structuredClone(request.target)), fixedOriginal = freeze(structuredClone(request.originalRevision));
    observations.set(observation.observationId, { observation, target: fixedTarget, original: fixedOriginal, document, version: document.version, text, signature: signature(fixedTarget, fixedOriginal, observation) });
    return { ok: true, value: observation };
  }

  async function openObserved(request: ObservedCandidateOpenRequest): Promise<SourceResult<SourceOpenOutcome>> {
    const selected = selectObservedCandidate(request);
    if (!selected.ok) return selected;
    const claim = signature(request.target, request.originalRevision, request.observation);
    const held = observations.get(request.observation.observationId);
    if (!held) return released.get(request.observation.observationId)?.signature === claim ? expired() : invalid('观察不属于本机保留的此会话/目标。');
    if (claim !== held.signature) return invalid('观察、原始目标或版本与宿主持有事实不符。');
    if (request.signal?.aborted || !live(held)) { releaseObservation(held.observation.observationId); return expired(); }
    const locator = selected.value.candidate.locators.find(value => value.type === 'text-position' && value.unit === 'utf16');
    if (!locator || locator.type !== 'text-position') return invalid('所选候选没有已保留的 UTF-16 落点。');
    let editor: Vscode.TextEditor;
    try { editor = await api.window.showTextDocument(held.document, { preview: false, preserveFocus: false }); }
    catch {
      if (request.signal?.aborted || !live(held)) { releaseObservation(held.observation.observationId); return expired(); }
      return outcome('unavailable', '原生编辑器无法打开所选当前文档。');
    }
    if (request.signal?.aborted || !live(held) || editor.document !== held.document) { releaseObservation(held.observation.observationId); return expired(); }
    const start = held.document.positionAt(locator.start), end = held.document.positionAt(locator.end);
    if (held.document.offsetAt(start) !== locator.start || held.document.offsetAt(end) !== locator.end) return invalid('候选坐标超出原观察表示。');
    editor.selection = new api.Selection(start, end);
    editor.revealRange(new api.Range(start, end), api.TextEditorRevealType.InCenterIfOutsideViewport);
    return outcome('opened', '已打开明确选择的当前候选；未修改历史或 workflow。', { representation: 'current', targetLocated: true });
  }

  async function openCanonicalCandidate(request: Extract<SourceOpenRequest, { intent: 'candidate' }>): Promise<SourceResult<SourceOpenOutcome>> {
    const selected = selectResolutionCandidate({ target: request.target, observedRevision: request.revision, resolution: request.resolution, selection: request.selection });
    if (!selected.ok) return invalid(selected.error.message);
    const held = observations.get(request.observationBinding.observationId) ?? released.get(request.observationBinding.observationId);
    if (!held) return invalid('canonical binding 不属于保留的观察。');
    const { observation, original, target } = held;
    const bindingMap = request.observationBinding;
    if (!same(request.target, target) || !same(request.validity, observation.validity) || bindingMap.resolutionId !== request.resolution.resolutionId || request.resolution.resolverSourceId !== binding.sourceId || request.resolution.status !== observation.status || request.resolution.resolvedAt !== observation.observedAt || bindingMap.revisionBindings.length !== observation.revisionFacts.length || bindingMap.candidateBindings.length !== observation.candidateFacts.length || request.resolution.candidates.length !== observation.candidateFacts.length) return invalid('canonical observation binding 不完整或不一致。');
    if (new Set(bindingMap.revisionBindings.map(v => v.revisionKey)).size !== bindingMap.revisionBindings.length || new Set(bindingMap.revisionBindings.map(v => v.revisionId)).size !== bindingMap.revisionBindings.length || new Set(bindingMap.candidateBindings.map(v => v.candidateKey)).size !== bindingMap.candidateBindings.length || new Set(bindingMap.candidateBindings.map(v => v.candidateId)).size !== bindingMap.candidateBindings.length) return invalid('canonical binding 包含重复 key。');
    for (const fact of observation.candidateFacts) {
      const id = bindingMap.candidateBindings.find(v => v.candidateKey === fact.candidateKey)?.candidateId;
      const revisionId = bindingMap.revisionBindings.find(v => v.revisionKey === fact.revisionKey)?.revisionId;
      const candidate = request.resolution.candidates.find(v => v.candidateId === id);
      if (!candidate || !revisionId || !same(candidate, { candidateId: id, resourceId: target.resourceId, revisionId, label: fact.label, locators: fact.locators, reasons: fact.reasons })) return invalid('canonical candidate 与原观察不符。');
    }
    const fact = observation.revisionFacts.find(v => bindingMap.revisionBindings.some(b => b.revisionKey === v.revisionKey && b.revisionId === request.revision.revisionId));
    if (!fact || request.revision.sourceId !== binding.sourceId || request.revision.contentDigest !== fact.contentDigest || request.revision.sizeBytes !== fact.sizeBytes || request.revision.capturedAt !== fact.capturedAt || request.revision.availability !== fact.availability || !same(request.revision.gaps, fact.gaps) || request.revision.identity.kind !== 'snapshot' || request.revision.identity.mediaType !== 'text/plain' || request.revision.identity.snapshotRef.revisionId !== request.revision.revisionId) return invalid('canonical revision 与原观察不符。');
    const key = bindingMap.candidateBindings.find(v => v.candidateId === selected.value.candidateId)?.candidateKey;
    if (!key) return invalid('所选 canonical candidate 没有本机 key。');
    return openObserved({ intent: 'observed-candidate', target, originalRevision: original, observation, selection: { observationId: observation.observationId, candidateKey: key }, signal: request.signal });
  }

  async function open(request: SourceOpenRequest): Promise<SourceResult<SourceOpenOutcome>> {
    try {
      if (request.intent === 'observed-candidate') return await openObserved(request);
      if (request.intent === 'candidate') return await openCanonicalCandidate(request);
      const target = parseContract('target', request.target), revision = parseContract('revision', request.revision);
      if (!target.ok || !revision.ok || request.target.resourceId !== request.revision.resourceId || request.target.revisionId !== request.revision.revisionId) return invalid('原 target/revision 绑定无效。');
      if (!active() || request.signal?.aborted) return { ok: false, error: { code: 'cancelled', message: '导航已取消。' } };
      if (request.intent === 'historical') {
        const view = [...views.values()].find(value => same(value.context.annotation.target, request.target) && same(value.context.target.revision, request.revision));
        if (!view) return outcome('unavailable', '请先以完整的 annotation/version/targetRevisionId 打开授权历史。');
        const shown = await openHistory(view.context.basis, { signal: request.signal });
        return shown.ok ? outcome('presented', '已按原 basis 读取历史。', { representation: 'historical', scope: shown.value.scope, targetLocated: false }) : { ok: false, error: { code: 'unavailable', message: json(shown.error) } };
      }
      if (request.revision.sourceId !== binding.sourceId) return invalid('原版本不属于此导航来源。');
      const context = currentContext(request.target.resourceId);
      if (!context.ok) return context;
      const association = documents.get(request.target.resourceId)!, document = association.document;
      const editor = await api.window.showTextDocument(document, { preview: false });
      if (!active() || !local() || request.signal?.aborted || !nativeDocument(document) || documents.get(request.target.resourceId) !== association || editor.document !== document) return outcome('unavailable', '当前资源打开期间会话或关联已改变。');
      return outcome('opened', '仅打开明确关联的当前资源，未定位原目标。', { representation: 'current', targetLocated: false });
    } catch { return invalid('导航输入或原生文档已不可用。'); }
  }

  async function chooseCandidate(basis: FrozenAnnotation): Promise<SourceResult<SourceOpenOutcome>> {
    const history = await openHistory(basis);
    if (!history.ok) return { ok: false, error: { code: 'unavailable', message: json(history.error) } };
    const target = history.value.context.annotation.target, originalRevision = history.value.context.target.revision;
    const context = currentContext(target.resourceId);
    if (!context.ok) return context;
    const result = await resolve({ target, originalRevision, representation: { kind: 'current', context: context.value } });
    if (!result.ok) return result;
    const observation = result.value;
    try {
      if (!observation.candidateFacts.length) return outcome('unavailable', '当前内容中没有完整匹配候选。');
      const token = new api.CancellationTokenSource();
      const cancel = () => token.cancel();
      lifetime.signal.addEventListener('abort', cancel, { once: true });
      if (lifetime.signal.aborted) token.cancel();
      try {
        const selected = await api.window.showQuickPick(observation.candidateFacts.map(fact => ({ label: fact.label, description: fact.reasons.map(value => value.reason).join('；'), key: fact.candidateKey })), { title: '明确选择当前候选（不会更新历史或 workflow）', ignoreFocusOut: true }, token.token);
        if (!selected || !active()) return { ok: false, error: { code: 'cancelled', message: '候选选择已取消。' } };
        return await openObserved({ intent: 'observed-candidate', target, originalRevision, observation, selection: { observationId: observation.observationId, candidateKey: selected.key } });
      } finally { lifetime.signal.removeEventListener('abort', cancel); token.dispose(); }
    } finally { releaseObservation(observation.observationId); }
  }
  return { get available() { return active(); }, openHistory, associateCurrentResource, currentContext, resolve, open, chooseCandidate, releaseObservation, close };
}
