/** @aiPurpose Maps exact scoped annotation history into the accepted Browser presenter without reading current content or writing business state. */
import { canonicalJson, type ContextGap, type EvidenceRef, type FrozenAnnotation, type JsonValue } from '@dancingai/feedback/history-model';
import { callClientQuery, parseAnnotationContext, parseEvidencePayload } from '@dancingai/feedback/clients';
import type { AnnotationContext, AnnotationEvidenceContext, CallOptions, ClientError, EvidencePayload, ProjectClient, QueryResult } from '@dancingai/feedback/clients';
import { createBrowserHistory, freezeBrowserValue, presentBrowserHistory, type BrowserHistory } from './history.js';
import type { BrowserAssociation } from './resolve.js';
import type { BrowserProjectSession } from './project-contract.js';
import type { SourceOpenOutcome, SourceResult } from '../../src/index.js';

/** @aiPurpose Separates captured evidence metadata from this read's delivery result. @aiUsage Missing metadata or capture-time missing content has no invented payload/ref; read failures never rewrite completeness. */
export type BrowserProjectHistorySlot = { readonly metadata: AnnotationEvidenceContext; readonly read?: QueryResult<EvidencePayload> };

/** @aiPurpose Owns one exact saved context and independently copied history bytes. @aiUsage Use history with accepted navigation only after explicit page selection; present defaults to the trusted extension origin. Dispose releases views and retained bytes, never stored data. */
export type BrowserProjectHistorySnapshot = {
  readonly context: AnnotationContext;
  readonly association: BrowserAssociation;
  readonly slots: ReadonlyArray<BrowserProjectHistorySlot>;
  readonly history: BrowserHistory;
  readonly present: (document: Document) => SourceResult<SourceOpenOutcome>;
  readonly dispose: () => void;
};

/** @aiPurpose Binds history reads to a borrowed acquired session and explicit current association. @aiUsage The host owns acquisition/close and must invalidate or dispose before project/source/document switches; isCurrent supplies its live generation guard. */
export type BrowserProjectHistoryOptions = {
  readonly session: BrowserProjectSession;
  readonly association: BrowserAssociation;
  readonly isCurrent: () => boolean;
  readonly presentationOrigin: string;
  readonly maxEvidenceBytes?: number;
};

/** @aiPurpose Serializes historical presentation generations while keeping current navigation independent. @aiUsage A new read or cancel releases the previous owned snapshot; dispose never closes the borrowed session. */
export type BrowserProjectHistory = {
  readonly read: (basis: FrozenAnnotation, options?: CallOptions) => Promise<QueryResult<BrowserProjectHistorySnapshot>>;
  readonly cancel: () => void;
  readonly dispose: () => void;
};

const same = (left: unknown, right: unknown) => canonicalJson(left as JsonValue) === canonicalJson(right as JsonValue);
const cancelled = (): QueryResult<never> => ({ ok: false, error: { kind: 'client', code: 'cancelled', message: 'Historical read was cancelled or its association expired.' } });
const invalid = (message: string): QueryResult<never> => ({ ok: false, error: { kind: 'client', code: 'invalid-response', message } });
const readGap = (description: string): ContextGap => ({ code: 'missing-evidence', severity: 'warning', canContinue: true, description });
const errorText = (error: ClientError) => error.kind === 'domain' ? `${error.error.code}: ${error.error.message}` : `${error.code}: ${error.message}`;

async function digest(bytes: Uint8Array): Promise<string> {
  const hash = await globalThis.crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>);
  return `sha256:${Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('')}`;
}

async function readExact(
  client: ProjectClient, basis: FrozenAnnotation, association: BrowserAssociation,
  presentationOrigin: string, maxEvidenceBytes: number, current: () => boolean, options: CallOptions,
): Promise<QueryResult<BrowserProjectHistorySnapshot>> {
  const contextRead = await callClientQuery(() => client.readAnnotationContext(basis, options), value => parseAnnotationContext(basis, structuredClone(value)), options);
  if (!contextRead.ok) return contextRead;
  const context = freezeBrowserValue(contextRead.value);
  if (context.annotation.projectId !== client.projectId || association.projectId !== client.projectId
    || context.target.revision.sourceId !== association.sourceId || context.annotation.target.resourceId !== association.resourceId) {
    return invalid('Exact history does not match the explicit project/source/resource association.');
  }
  const slots: BrowserProjectHistorySlot[] = [], payloads: EvidencePayload[] = [];
  const gaps: ContextGap[] = [...context.target.revision.gaps];
  const identity = context.target.revision.identity;
  const fullRef: EvidenceRef | undefined = identity.kind === 'snapshot' ? identity.snapshotRef : identity.kind === 'file' ? identity.contentRef : undefined;
  let bytesRead = 0, scope: 'full' | 'fragment' = 'fragment';
  for (const metadata of context.evidenceSlots) {
    if (options.signal?.aborted || !current()) return cancelled();
    if (metadata.status === 'gap') {
      slots.push({ metadata });
      gaps.push(readGap(`Historical metadata ${metadata.evidenceId}: ${metadata.error.code}: ${metadata.error.message}`));
      continue;
    }
    gaps.push(...metadata.revision.gaps);
    const { summary } = metadata;
    if (summary.completeness === 'missing') {
      slots.push({ metadata }); gaps.push(summary.gap);
      continue;
    }
    const ref = { evidenceId: summary.evidenceId, revisionId: summary.revisionId };
    let read = await callClientQuery(() => client.readAnnotationEvidence({ basis, ref }, options), value => parseEvidencePayload(ref, structuredClone(value)), options);
    if (options.signal?.aborted || !current()) return cancelled();
    if (read.ok) {
      const payload = read.value;
      const bytes = payload.status === 'bytes' ? payload.bytes
        : payload.status === 'available' && payload.content.kind === 'inline-text' ? new TextEncoder().encode(payload.content.text)
        : payload.status === 'available' ? new TextEncoder().encode(canonicalJson(payload.content as unknown as JsonValue)) : undefined;
      if (bytes && bytes.byteLength > maxEvidenceBytes - bytesRead) read = invalid('Historical read exceeds the explicit retained-evidence byte budget; no truncated representation was retained.');
      else if (bytes) {
        try {
          if (payload.status === 'bytes' && (payload.manifest.mediaType !== summary.mediaType
            || summary.digest !== undefined && payload.manifest.digest !== summary.digest
            || await digest(bytes) !== payload.manifest.digest)) read = invalid('Historical bytes do not match their exact manifest or captured metadata.');
          else if (payload.status === 'available' && payload.content.kind === 'inline-text' && summary.digest !== undefined
            && await digest(bytes) !== summary.digest) read = invalid('Historical text does not match its captured digest.');
        } catch { read = invalid('Historical byte integrity could not be verified.'); }
        if (read.ok) bytesRead += bytes.byteLength;
      }
    }
    if (options.signal?.aborted || !current()) return cancelled();
    slots.push({ metadata, read });
    if (!read.ok) {
      gaps.push(readGap(`Historical evidence ${ref.evidenceId} delivery/read gap: ${errorText(read.error)}`));
      continue;
    }
    payloads.push(read.value);
    if (read.value.status === 'forbidden' || read.value.status === 'unavailable') {
      gaps.push(readGap(`Historical evidence ${ref.evidenceId}: ${read.value.status}: ${read.value.description}`));
    } else if (fullRef && same(fullRef, ref) && summary.completeness === 'complete'
      && context.target.revision.availability === 'available'
      && (read.value.status === 'bytes' || read.value.status === 'available' && read.value.content.kind !== 'external')) scope = 'full';
  }
  if (options.signal?.aborted || !current()) return cancelled();
  const frozen = createBrowserHistory({ kind: 'authorized', target: context.annotation.target, revision: context.target.revision, evidence: payloads, scope, gaps });
  let retainedSlots: ReadonlyArray<BrowserProjectHistorySlot> = slots, disposed = false;
  const views = new Set<() => void>();
  const dispose = () => { disposed = true; for (const close of views) close(); views.clear(); frozen.dispose(); retainedSlots = []; };
  const history: BrowserHistory = {
    matches(target, revision) { if (!current()) dispose(); return frozen.matches(target, revision); },
    read() {
      if (!current()) dispose();
      const view = frozen.read();
      if (disposed) return view;
      return freezeBrowserValue({ ...view, text: [
        '原始批注历史 · 只读',
        `annotation: ${basis.annotationId} / version: ${basis.version} / targetRevision: ${basis.targetRevisionId}`,
        `bodyVersion: ${context.annotation.body.bodyVersionId}`,
        `当时正文：${context.annotation.body.text}`,
        `当时 workflow: ${context.annotation.workflow}`,
        '当前页面、当前批注版本与 Thread 均未读取；当前导航是独立明确动作。',
        view.text,
      ].join('\n'), outcome: { ...view.outcome, status: 'presented', description: 'Original saved annotation body/version and exact authorized context; read gaps do not change captured completeness.' } });
    },
    dispose,
  };
  return { ok: true, value: {
    context, association,
    get slots() { return freezeBrowserValue(structuredClone(retainedSlots)); },
    history, dispose,
    present(document) {
      if (!current()) dispose();
      if (disposed || options.signal?.aborted) return { ok: false, error: { code: 'cancelled', message: 'Historical presentation was released.' } };
      let origin: string | undefined;
      try { const url = new URL(document.URL); origin = `${url.protocol}//${url.host}`; } catch { /* Invalid document URLs have no presentation authority. */ }
      if (!/^chrome-extension:\/\/[a-p]{32}$/.test(presentationOrigin) || origin !== presentationOrigin) {
        return { ok: false, error: { code: 'invalid-input', message: 'Project history presentation requires the explicitly trusted extension origin.' } };
      }
      const view = presentBrowserHistory(document, history); views.add(view.dispose);
      return { ok: true, value: view.outcome };
    },
  } };
}

/** @aiPurpose Reads only complete frozen context and its owned evidence under one acquired session generation. @aiUsage Borrow session from the injected public host port, supply explicit association/live guard and extension origin, then dispose before replacing that binding. */
export function createBrowserProjectHistory(input: BrowserProjectHistoryOptions): BrowserProjectHistory {
  const association = freezeBrowserValue(structuredClone(input.association));
  const maxEvidenceBytes = input.maxEvidenceBytes ?? 16 * 1024 * 1024;
  const { session } = input, client = session.client, target = freezeBrowserValue(structuredClone(session.target));
  let disposed = false, generation = 0, pending: AbortController | undefined, snapshot: BrowserProjectHistorySnapshot | undefined;
  const current = () => {
    try { return !disposed && !session.invalidated.aborted && session.client === client && same(session.target, target) && same(input.association, association) && input.isCurrent(); }
    catch { return false; }
  };
  const cancel = () => { generation++; pending?.abort(); pending = undefined; snapshot?.dispose(); snapshot = undefined; };
  const dispose = () => { if (disposed) return; disposed = true; cancel(); session.invalidated.removeEventListener('abort', dispose); };
  session.invalidated.addEventListener('abort', dispose, { once: true });
  if (session.invalidated.aborted) dispose();
  return {
    cancel, dispose,
    async read(basis, options = {}) {
      cancel();
      if (!current() || options.signal?.aborted) return cancelled();
      if (!Number.isSafeInteger(maxEvidenceBytes) || maxEvidenceBytes < 1 || !association.sessionId
        || association.projectId !== client.projectId || target.projectId !== client.projectId || !same(target.actor, client.actor)) {
        return invalid('History requires the immutable acquired target/actor, explicit project association and positive finite evidence byte budget.');
      }
      const attempt = generation, controller = new AbortController(); pending = controller;
      const abort = () => controller.abort();
      options.signal?.addEventListener('abort', abort, { once: true });
      try {
        const fixed = freezeBrowserValue(structuredClone(basis));
        const result = await readExact(client, fixed, association, input.presentationOrigin, maxEvidenceBytes,
          () => current() && generation === attempt && !controller.signal.aborted, { signal: controller.signal });
        if (!current() || generation !== attempt || controller.signal.aborted) {
          if (result.ok) result.value.dispose();
          return cancelled();
        }
        if (result.ok) snapshot = result.value;
        return result;
      } finally {
        options.signal?.removeEventListener('abort', abort);
        if (pending === controller && !snapshot) pending = undefined;
      }
    },
  };
}
