import { asByteDigest, asIsoDateTime, asSourceId, asResourceId, parseContract, canonicalJson } from '@dancingai/feedback/history-model';
import type * as Core from '@dancingai/feedback/history-model';
import type { CaptureGraph, EvidenceFact, ByteRepresentation } from '@dancingai/feedback/clients';
import type { CaptureFacts, CapturedAttachment, FrozenTextInput, SourceBinding, SourceResult } from './index.js';

/** @aiPurpose Inspects exact UTF-8 text without normalization or encoder replacement. @aiUsage Reject unpaired surrogates before passing text to TextEncoder. */
export function inspectText(text: string): { readonly byteLength: number; readonly representation: Extract<Core.ByteRepresentation, { kind: 'text' }> } {
  let byteLength = 0;
  for (const character of text) {
    const point = character.codePointAt(0)!;
    if (point >= 0xd800 && point <= 0xdfff) throw new TypeError('Text contains an unpaired surrogate');
    byteLength += point <= 0x7f ? 1 : point <= 0x7ff ? 2 : point <= 0xffff ? 3 : 4;
  }
  const newlines = new Set(text.match(/\r\n|\r|\n/g) ?? []);
  const newline = newlines.size === 0 ? 'none' : newlines.size > 1 ? 'mixed' : newlines.has('\r\n') ? 'crlf' : newlines.has('\r') ? 'cr' : 'lf';
  return { byteLength, representation: { kind: 'text', encoding: 'utf-8', newline, bom: text.startsWith('\uFEFF') } };
}

/** @aiPurpose Maps canonical integrity metadata to the Client wire envelope. @aiUsage Actual bytes stay outside this value and must match the canonical manifest. */
export function toClientByteRepresentation(manifest: Core.ByteManifest, redactions: ReadonlyArray<Core.Redaction> = []): ByteRepresentation {
  const checked = parseContract('byteManifest', manifest);
  if (!checked.ok) throw new TypeError(checked.error.message);
  return { byteLength: manifest.byteLength, representation: structuredClone(manifest.representation), digest: { algorithm: 'sha256', value: manifest.digest.slice(7) }, normalization: { kind: 'none' }, redactions: structuredClone(redactions) };
}

function nonempty(value: string, label: string): void {
  if (typeof value !== 'string' || !value.trim() || /[\u0000-\u001f]/.test(value)) throw new TypeError(`${label} must be nonempty and contain no control characters`);
}

function position(text: string, offset: number): { line: number; column: number } {
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > text.length) throw new TypeError('Selection is outside frozen UTF-16 text');
  const previous = text.charCodeAt(offset - 1), next = text.charCodeAt(offset);
  if (previous >= 0xd800 && previous <= 0xdbff && next >= 0xdc00 && next <= 0xdfff) throw new TypeError('Selection splits a surrogate pair');
  if (text[offset - 1] === '\r' && text[offset] === '\n') throw new TypeError('Selection splits a CRLF line separator');
  let line = 1, lineStart = 0;
  for (const match of text.matchAll(/\r\n|\r|\n/g)) {
    const after = match.index + match[0].length;
    if (after > offset) break;
    line++; lineStart = after;
  }
  return { line, column: offset - lineStart + 1 };
}

function validateInput(input: FrozenTextInput): void {
  nonempty(input.captureId, 'captureId'); nonempty(input.mediaType, 'mediaType');
  nonempty(input.descriptor.sourceVersion, 'sourceVersion');
  asIsoDateTime(input.capturedAt);
  const checked = parseContract('sourceProfile', input.descriptor.profile);
  if (!checked.ok) throw new TypeError(checked.error.message);
  if (input.descriptor.operations.capture.status === 'unsupported') throw new TypeError('Capture is unsupported by this descriptor');
  for (const limit of [input.policy.maxCaptureBytes, input.policy.maxInlineBytes]) {
    if (!Number.isSafeInteger(limit) || limit < 0) throw new TypeError('Capture byte limits must be nonnegative safe integers');
  }
  if (!['full', 'selection'].includes(input.policy.context)) throw new TypeError('Unknown capture context policy');
  if (input.identity.kind === 'file') {
    nonempty(input.identity.workspaceId, 'workspaceId'); nonempty(input.identity.relativePath, 'relativePath');
    if (/^(?:[\/\\]|[A-Za-z]:)/.test(input.identity.relativePath) || input.identity.relativePath.split(/[\/\\]/).includes('..')) throw new TypeError('File identity needs a nonescaping relative path');
  }
}

/** @aiPurpose Builds an isolated frozen text graph with explicit budgets and gaps. @aiUsage Supply a hash of the exact provided bytes; this function performs no host acquisition or project writes. */
export async function captureFrozenText(input: FrozenTextInput, hashBytes: (bytes: Uint8Array) => Promise<Core.ByteDigest>): Promise<SourceResult<CaptureFacts>> {
  if (input.signal?.aborted) return { ok: false, error: { code: 'cancelled', message: 'Capture cancelled' } };
  try {
    const { signal, ...data } = input;
    const frozen = structuredClone(data);
    validateInput(frozen);
    const fullFacts = inspectText(frozen.text);
    const whole = frozen.selection.kind === 'whole';
    if (!whole && frozen.selection.kind !== 'range') throw new TypeError('Unknown selection kind');
    const start = frozen.selection.kind === 'whole' ? 0 : Math.min(frozen.selection.anchor, frozen.selection.active);
    const end = frozen.selection.kind === 'whole' ? frozen.text.length : Math.max(frozen.selection.anchor, frozen.selection.active);
    const from = position(frozen.text, start), to = position(frozen.text, end);
    if (!whole && start === end) throw new TypeError('Empty selection requires an explicit whole-document action');
    const kind = whole ? 'whole-resource' : 'text';
    const profile = frozen.descriptor.profile;
    if (!profile.targetKinds.includes(kind)) return { ok: false, error: { code: 'unsupported', message: `Profile does not support ${kind}` } };
    const selectedText = frozen.text.slice(start, end);
    const gaps: Core.ContextGap[] = [...(frozen.gaps ?? [])];
    const redactions = frozen.redactions ?? [];
    if (redactions.length && !gaps.some(gap => gap.code === 'redacted')) gaps.push({ code: 'redacted', severity: 'warning', description: 'Captured text contains only the permitted redacted representation.', canContinue: true });
    const evidence: EvidenceFact[] = [], attachments: CapturedAttachment[] = [];
    let retainedBytes = 0;
    const maxInline = Math.min(frozen.policy.maxInlineBytes, profile.limits?.maxInlineBytes ?? Infinity);
    const canRetain = (text: string) => {
      const facts = inspectText(text);
      const inline = facts.byteLength <= maxInline && !facts.representation.bom;
      return facts.byteLength + retainedBytes <= frozen.policy.maxCaptureBytes && (inline ? profile.evidenceKinds.includes('inline-text') : profile.evidenceKinds.includes('blob') && facts.byteLength <= (profile.limits?.maxAttachmentBytes ?? Infinity));
    };
    const missing = (key: string, role: Core.EvidenceRole, gap: Core.ContextGap) => {
      gaps.push(gap);
      evidence.push({ evidenceKey: key, revisionKey: 'revision', role, mediaType: frozen.mediaType, capturedAt: frozen.capturedAt, redactions, state: 'missing', gap });
    };
    const retain = async (key: string, role: Core.EvidenceRole, text: string, offsets?: { start: number; end: number }) => {
      const facts = inspectText(text), bytes = new TextEncoder().encode(text);
      const digest = asByteDigest(await hashBytes(bytes.slice()));
      const manifest: Core.ByteManifest = { ...facts, mediaType: frozen.mediaType, digest };
      const base = { evidenceKey: key, revisionKey: 'revision', role, mediaType: frozen.mediaType, capturedAt: frozen.capturedAt, redactions };
      if (facts.byteLength <= maxInline && !facts.representation.bom) evidence.push({ ...base, state: 'inline', completeness: 'complete', content: { kind: 'inline-text', text, ...offsets }, digest });
      else {
        evidence.push({ ...base, state: 'acquired', completeness: 'complete', bytes: toClientByteRepresentation(manifest, redactions) });
        attachments.push({ evidenceKey: key, bytes, manifest });
      }
      retainedBytes += facts.byteLength;
      return manifest;
    };
    let fullManifest: Core.ByteManifest | undefined;
    const selectedRetained = canRetain(selectedText) && (!whole || profile.canCaptureFullRevision);
    if (whole) {
      if (selectedRetained && profile.canCaptureFullRevision) fullManifest = await retain('full', 'primary', frozen.text);
      else missing('full', 'primary', { code: 'missing-evidence', severity: 'blocking', description: 'The whole document exceeds the permitted evidence budget or representation capability.', canContinue: false });
    } else {
      if (selectedRetained) await retain('selection', 'primary', selectedText, { start, end });
      else missing('selection', 'primary', { code: 'missing-evidence', severity: 'blocking', description: 'Selected text exceeds the permitted evidence budget or representation capability.', canContinue: false });
      if (selectedRetained && frozen.policy.context === 'full' && profile.canCaptureFullRevision && canRetain(frozen.text)) fullManifest = await retain('full', 'context', frozen.text);
      else missing('full', 'context', { code: 'full-revision-unavailable', severity: 'warning', description: frozen.policy.context === 'selection' ? 'Only the explicitly permitted selection was retained; full revision was not retained.' : 'Full revision was not retained within the source capability and capture budget.', canContinue: true });
    }
    if (signal?.aborted) return { ok: false, error: { code: 'cancelled', message: 'Capture cancelled before publication' } };
    const selectors: Core.Selector[] = [];
    if (selectedRetained && selectedText.trim() && profile.selectorTypes.includes('text-quote')) selectors.push({ type: 'text-quote', exact: selectedText });
    if (profile.selectorTypes.includes('text-position')) selectors.push({ type: 'text-position', start, end, unit: 'utf16' });
    if (profile.selectorTypes.includes('line-range')) selectors.push({ type: 'line-range', startLine: from.line, startColumn: from.column, endLine: to.line, endColumn: to.column });
    if (frozen.identity.kind === 'file' && profile.selectorTypes.includes('path')) selectors.push({ type: 'path', path: frozen.identity.relativePath });
    // This is a display summary only; selectors, evidence and bytes retain the exact captured text.
    const displayLabel = Array.from(selectedText.replace(/[\u0000-\u001f\u007f]/g, ' ')).slice(0, 120).join('');
    const capabilities = [...profile.targetKinds.map(target => `capture.${target}`), ...(profile.canCaptureFullRevision ? ['capture.full-revision'] : [])];
    const identity = frozen.identity.kind === 'file' ? { ...frozen.identity, contentEvidenceKey: 'full' } : { ...frozen.identity, snapshotEvidenceKey: 'full' };
    const facts: CaptureFacts = {
      captureId: frozen.captureId, capturedAt: frozen.capturedAt,
      source: { sourceType: profile.sourceType, sourceVersion: frozen.descriptor.sourceVersion, capabilities },
      resourceHint: frozen.resourceHint,
      revisionFacts: [{ revisionKey: 'revision', capturedAt: frozen.capturedAt, identity, availability: fullManifest ? 'available' : selectedRetained ? 'partial' : 'unavailable', gaps, ...(fullManifest ? { contentDigest: fullManifest.digest, sizeBytes: fullFacts.byteLength } : {}) }],
      targetFact: { revisionKey: 'revision', kind, selectors, sourceCapabilities: capabilities, ...(selectedRetained && displayLabel.trim() ? { capturedLabel: displayLabel } : {}) },
      evidenceFacts: evidence, gaps, attachments,
      ...(fullManifest ? { textRepresentation: { evidenceKey: 'full', unit: 'utf16' as const, description: 'Exact frozen UTF-8 text; original Unicode and newline characters preserved.' } } : {}),
    };
    return { ok: true, value: facts };
  } catch (error) {
    return { ok: false, error: { code: 'invalid-input', message: error instanceof Error ? error.message : 'Invalid frozen text capture' } };
  }
}

function assertLocalGraph(facts: CaptureFacts): void {
  nonempty(facts.captureId, 'captureId');
  const revisions = new Map(facts.revisionFacts.map(item => [item.revisionKey, item]));
  const evidence = new Map(facts.evidenceFacts.map(item => [item.evidenceKey, item]));
  if (!revisions.size || revisions.size !== facts.revisionFacts.length || evidence.size !== facts.evidenceFacts.length) throw new TypeError('Capture-local keys must be present and unique');
  if (!revisions.has(facts.targetFact.revisionKey)) throw new TypeError('Target references an unknown revision key');
  for (const item of facts.revisionFacts) {
    nonempty(item.revisionKey, 'revisionKey');
    for (const parent of item.parentRevisionKeys ?? []) if (!revisions.has(parent)) throw new TypeError('Parent revision key is missing');
    const key = item.identity.kind === 'file' ? item.identity.contentEvidenceKey : item.identity.kind === 'snapshot' ? item.identity.snapshotEvidenceKey : undefined;
    if (key !== undefined) {
      const content = evidence.get(key);
      if (!content || content.revisionKey !== item.revisionKey) throw new TypeError('Revision content evidence reference is missing or belongs to another revision');
      if (item.availability === 'available' && (content.state === 'missing' || content.completeness !== 'complete')) throw new TypeError('Available revisions require complete captured content');
    }
  }
  const attached = new Map(facts.attachments.map(item => [item.evidenceKey, item]));
  if (attached.size !== facts.attachments.length) throw new TypeError('Attachment keys must be unique');
  for (const item of facts.evidenceFacts) {
    nonempty(item.evidenceKey, 'evidenceKey');
    if (!revisions.has(item.revisionKey)) throw new TypeError('Evidence references an unknown revision key');
    if (item.state === 'missing') {
      if (['content', 'bytes', 'digest', 'manifest'].some(key => key in item) || attached.has(item.evidenceKey)) throw new TypeError('Missing evidence cannot contain bytes, content or integrity metadata');
    } else if (item.state === 'acquired') {
      const attachment = attached.get(item.evidenceKey);
      if (!attachment || attachment.bytes.byteLength !== item.bytes.byteLength || attachment.manifest.digest !== `sha256:${item.bytes.digest.value}` || attachment.manifest.mediaType !== item.mediaType || canonicalJson(toClientByteRepresentation(attachment.manifest, item.redactions)) !== canonicalJson(item.bytes)) throw new TypeError('Acquired evidence requires matching frozen bytes and canonical manifest');
    }
  }
  for (const [key] of attached) if (evidence.get(key)?.state !== 'acquired') throw new TypeError('Attachment does not belong to acquired evidence');
  if (facts.textRepresentation) {
    const representation = evidence.get(facts.textRepresentation.evidenceKey);
    if (!representation || representation.state === 'missing') throw new TypeError('Text representation must refer to captured evidence');
  }
}

/** @aiPurpose Adds an explicit application source identity to a closed local graph. @aiUsage Copies facts without allocating IDs, staging bytes or mutating captured data. */
export function bindCaptureFacts(facts: CaptureFacts, binding: SourceBinding): SourceResult<CaptureGraph> {
  try {
    asSourceId(binding.sourceId);
    if (binding.knownResourceId !== undefined) asResourceId(binding.knownResourceId);
    assertLocalGraph(facts);
    return { ok: true, value: structuredClone({
      captureId: facts.captureId, source: { ...facts.source, sourceId: binding.sourceId },
      resourceHint: { ...facts.resourceHint, sourceId: binding.sourceId, ...(binding.knownResourceId === undefined ? {} : { knownResourceId: binding.knownResourceId }) },
      revisions: facts.revisionFacts, target: facts.targetFact, evidence: facts.evidenceFacts, gaps: facts.gaps,
      ...(facts.textRepresentation ? { textRepresentation: facts.textRepresentation } : {}),
    }) };
  } catch (error) { return { ok: false, error: { code: 'invalid-input', message: error instanceof Error ? error.message : 'Invalid capture graph' } }; }
}
