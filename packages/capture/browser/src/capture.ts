/** @aiPurpose Converts a frozen permitted web sample into bounded public facts without project writes. */
import type { IsoDateTime } from '@dancingai/feedback/history-model';
import type { CaptureFacts, CapturePolicy, SourceDescriptor, SourceResult } from '../../src/index.js';
import type { BrowserSample } from './session.js';

/** @aiPurpose Builds a bounded partial web capture from an already frozen sample. @aiUsage Limits include serialized facts; oversized captures fail without truncating or replacing the user's quote. */
export function captureBrowserSample(sample: BrowserSample, descriptor: SourceDescriptor, policy: CapturePolicy): SourceResult<CaptureFacts> {
  if (!['selection', 'full'].includes(policy.context) ||
      !Number.isSafeInteger(policy.maxInlineBytes) || policy.maxInlineBytes <= 0 ||
      !Number.isSafeInteger(policy.maxCaptureBytes) || policy.maxCaptureBytes <= 0 ||
      policy.maxInlineBytes > policy.maxCaptureBytes) {
    return { ok: false, error: { code: 'invalid-input', message: 'Specify finite positive byte budgets with maxInlineBytes <= maxCaptureBytes.' } };
  }
  if (new TextEncoder().encode(sample.quote).byteLength > policy.maxInlineBytes) {
    return { ok: false, error: { code: 'invalid-input', message: 'Selected text exceeds the inline byte budget; select a smaller target. The original text is preserved.' } };
  }
  const capturedAt = sample.capturedAt as IsoDateTime;
  const revisionKey = 'page';
  const capabilities = ['text', 'element', 'dom', 'text-quote', 'rect', 'inline-text'];
  const value: CaptureFacts = {
    captureId: crypto.randomUUID(), capturedAt,
    source: { sourceType: descriptor.profile.sourceType, sourceVersion: descriptor.sourceVersion, capabilities },
    resourceHint: { kind: 'web-page', label: sample.title, addresses: [{ kind: 'url', value: sample.url, redactions: sample.redactions }] },
    revisionFacts: [{
      revisionKey, capturedAt, availability: 'partial', gaps: sample.gaps,
      identity: { kind: 'web', url: sample.url, title: sample.title, loadedAt: sample.loadedAt as IsoDateTime, viewport: sample.viewport },
    }],
    targetFact: { revisionKey, kind: sample.kind, selectors: sample.selectors, sourceCapabilities: capabilities },
    evidenceFacts: [{
      evidenceKey: 'selected-text', revisionKey, role: 'primary', mediaType: 'text/plain;charset=utf-8',
      state: 'inline', completeness: 'bounded', content: { kind: 'inline-text', text: sample.quote }, capturedAt, redactions: [],
    }],
    gaps: sample.gaps, attachments: [],
  };
  if (new TextEncoder().encode(JSON.stringify(value)).byteLength > policy.maxCaptureBytes) {
    return { ok: false, error: { code: 'invalid-input', message: 'Frozen facts exceed the total UTF-8 capture budget; select a smaller target.' } };
  }
  const freeze = (entry: unknown): void => {
    if (entry && typeof entry === 'object' && !Object.isFrozen(entry)) {
      Object.values(entry).forEach(freeze);
      Object.freeze(entry);
    }
  };
  freeze(value);
  return { ok: true, value };
}
