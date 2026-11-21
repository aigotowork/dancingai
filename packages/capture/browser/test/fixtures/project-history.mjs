import { createHash } from 'node:crypto';

export const extensionOrigin = `chrome-extension://${'a'.repeat(32)}`;
export const hash = bytes => `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
export const ok = value => ({ ok: true, value });
export function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

/** Controlled read-only Client/session fixture; no stored project, browser or provider is created. */
export function projectHistoryFixture(byteLength = 32) {
  const actor = { actorId: 'history-user', kind: 'user' };
  const projectId = 'history-project', sourceId = 'history-source', resourceId = 'history-page', revisionId = 'history-v1';
  const time = '2026-09-25T01:00:00.000Z', quote = '原始 Pro 引文\r\n二行 🧭';
  const association = { projectId, sourceId, resourceId, sessionId: 'history-session' };
  const resource = { projectId, resourceId, kind: 'web-page', canonicalKey: 'controlled-history-page', label: 'Captured page', aliases: [] };
  const gap = { code: 'full-revision-unavailable', severity: 'warning', canContinue: true, description: 'Only captured Browser fragments are represented.' };
  const revision = { revisionId, resourceId, sourceId, capturedAt: time, identity: { kind: 'web', url: 'https://example.invalid/history', loadedAt: time }, availability: 'partial', gaps: [gap] };
  const target = { targetId: 'history-target', resourceId, revisionId, kind: 'element', selectors: [{ type: 'dom', css: '.plan' }, { type: 'text-quote', exact: 'Pro' }], capturedLabel: 'original Pro', sourceCapabilities: ['dom', 'text-quote'] };
  const bytes = Uint8Array.from({ length: byteLength }, (_, index) => index % 251);
  const manifest = { digest: hash(bytes), byteLength, mediaType: 'image/png', representation: { kind: 'binary' } };
  const summaries = [
    { evidenceId: 'quote', revisionId, role: 'primary', mediaType: 'text/plain', completeness: 'bounded', digest: hash(quote) },
    { evidenceId: 'image', revisionId, role: 'visual', mediaType: 'image/png', completeness: 'bounded', digest: manifest.digest },
    { evidenceId: 'capture-missing', revisionId, role: 'context', mediaType: 'text/plain', completeness: 'missing', gap: { code: 'missing-evidence', severity: 'warning', canContinue: true, description: 'Not captured originally.' } },
  ];
  const basis = { annotationId: 'original-annotation', version: 1, targetRevisionId: revisionId };
  const annotation = {
    annotationId: basis.annotationId, projectId, target,
    body: { bodyVersionId: 'body-v1', text: '原始正文 v1\r\n不可用当前正文替换。', createdAt: time, createdBy: actor },
    evidenceIds: [...summaries.map(item => item.evidenceId), 'metadata-missing'], threadId: 'historical-thread', labels: [],
    workflow: 'draft', locationStatus: 'partial', createdBy: actor, createdAt: time, version: 1,
  };
  const context = {
    basis, annotation, target: { resource, revision },
    evidenceSlots: [
      ...summaries.map(summary => ({ status: 'available', summary, resource, revision })),
      { status: 'gap', evidenceId: 'metadata-missing', error: { code: 'not-found', message: 'Original metadata is unavailable.', retryable: false } },
    ],
  };
  const payloads = {
    quote: { status: 'available', ref: { evidenceId: 'quote', revisionId }, content: { kind: 'inline-text', text: quote } },
    image: { status: 'bytes', ref: { evidenceId: 'image', revisionId }, bytes, manifest },
  };
  const calls = [], writes = [], invalidation = new AbortController();
  const client = new Proxy({
    projectId, actor,
    async readAnnotationContext(input, options) { calls.push({ method: 'context', input: structuredClone(input), signal: options?.signal }); return ok(structuredClone(context)); },
    async readAnnotationEvidence(input, options) { calls.push({ method: 'evidence', input: structuredClone(input), signal: options?.signal }); return ok(structuredClone(payloads[input.ref.evidenceId])); },
  }, {
    get(object, key) {
      if (key in object) return object[key];
      return () => { writes.push(String(key)); throw new Error(`Unexpected operation ${String(key)}`); };
    },
  });
  let closeCalls = 0, current = true;
  const session = {
    target: { backend: 'filesystem', dataDir: '/controlled-not-created', projectId, actor },
    client, invalidated: invalidation.signal, actions: {},
    close: async () => { closeCalls++; invalidation.abort(); return ok(undefined); },
    verifyCaptureReceipt: () => { writes.push('verifyCaptureReceipt'); throw new Error('History must not verify mutations.'); },
  };
  return {
    basis, context, payloads, bytes, manifest, quote, association, session, client, calls, writes, invalidation,
    get closeCalls() { return closeCalls; },
    setCurrent(value) { current = value; },
    options: { session, association, presentationOrigin: extensionOrigin, isCurrent: () => current },
  };
}
