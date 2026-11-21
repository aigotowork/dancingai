/** @aiPurpose Presents owned frozen Browser facts or explicitly supplied authorized history independently from the current document. */
import { canonicalJson, type ContextGap, type JsonValue, type Revision, type Target } from '@dancingai/feedback/history-model';
import type { EvidencePayload } from '@dancingai/feedback/clients';
import type { CaptureFacts, CapturedAttachment, SourceOpenOutcome } from '../../src/index.js';

/** @aiPurpose Identifies the actual provenance of supplied historical material. @aiUsage Authorized payloads must already have been acquired by the application; this module performs no Client calls. */
export type BrowserHistoryInput =
  | { readonly kind: 'local'; readonly facts: CaptureFacts }
  | { readonly kind: 'authorized'; readonly target: Target; readonly revision: Revision; readonly evidence: ReadonlyArray<EvidencePayload>; readonly scope: 'full' | 'fragment'; readonly gaps: ReadonlyArray<ContextGap> };

/** @aiPurpose Keeps unavailable material visible beside frozen text and independent byte copies. @aiUsage A local capture is never described as persisted annotation history. */
export type BrowserHistoryView = {
  readonly provenance: BrowserHistoryInput['kind'];
  readonly scope: 'full' | 'fragment';
  readonly text: string;
  readonly gaps: ReadonlyArray<string>;
  readonly attachments: ReadonlyArray<CapturedAttachment>;
  readonly outcome: SourceOpenOutcome;
};

/** @aiPurpose Owns a historical snapshot until explicitly released. @aiUsage Each read returns independent bytes; disposal releases only this snapshot and never caller-owned originals. */
export type BrowserHistory = { readonly read: () => BrowserHistoryView; readonly matches: (target: Target, revision: Revision) => boolean; readonly dispose: () => void };

/** @aiPurpose Deep-freezes JSON observations while leaving separately copied binary buffers usable. @aiUsage Call only after taking ownership with structuredClone. */
export function freezeBrowserValue<T>(value: T): T {
  if (value && typeof value === 'object' && !ArrayBuffer.isView(value)) {
    Object.values(value).forEach(freezeBrowserValue);
    Object.freeze(value);
  }
  return value;
}

/** @aiPurpose Retains exact local or application-supplied historical content without consulting today's page. @aiUsage Keep the returned handle with the review; release it when the review closes. */
export function createBrowserHistory(input: BrowserHistoryInput): BrowserHistory {
  let retained: BrowserHistoryInput | undefined = freezeBrowserValue(structuredClone(input));
  const provenance = input.kind;
  return {
    matches(target, revision) {
      return retained?.kind === 'authorized' && canonicalJson(retained.target as unknown as JsonValue) === canonicalJson(target as unknown as JsonValue) && canonicalJson(retained.revision as unknown as JsonValue) === canonicalJson(revision as unknown as JsonValue);
    },
    read() {
      const text: string[] = [], gaps: string[] = [], attachments: CapturedAttachment[] = [];
      let scope: 'full' | 'fragment' = 'fragment';
      if (!retained) gaps.push('Historical presentation was released.');
      else if (retained.kind === 'local') {
        gaps.push(...retained.facts.gaps.map(gap => gap.description));
        for (const fact of retained.facts.evidenceFacts) {
          if (fact.state === 'inline' && fact.content.kind === 'inline-text') text.push(fact.content.text);
          else if (fact.state === 'missing') gaps.push(`Captured evidence ${fact.evidenceKey} is missing.`);
        }
        attachments.push(...structuredClone(retained.facts.attachments));
      } else {
        scope = retained.scope;
        gaps.push(...retained.gaps.map(gap => gap.description));
        for (const payload of retained.evidence) {
          if (payload.status === 'available' && payload.content.kind === 'inline-text') text.push(payload.content.text);
          else if (payload.status === 'bytes') attachments.push({ evidenceKey: payload.ref.evidenceId, bytes: payload.bytes.slice(), manifest: structuredClone(payload.manifest) });
          else if (payload.status === 'forbidden' || payload.status === 'unavailable') gaps.push(`Historical evidence is ${payload.status}; current content is not substituted.`);
          else gaps.push('Historical evidence is not an inline text or supplied byte representation.');
        }
      }
      const available = text.length > 0 || attachments.length > 0;
      return freezeBrowserValue({ provenance, scope, text: text.join('\n\n'), gaps, attachments, outcome: {
        status: available ? 'presented' : 'unavailable', representation: 'historical', scope, targetLocated: false,
        description: provenance === 'local' ? 'Frozen local fragment; not persisted history or current page content.' : 'Explicitly supplied authorized historical representation; no acquisition performed here.',
      } });
    },
    dispose() { retained = undefined; },
  };
}

/** @aiPurpose Materializes a frozen historical representation in an owned read-only view. @aiUsage The Browser navigation lifetime must call dispose; only supplied bytes are linked, and URLs are revoked without altering caller data. */
export function presentBrowserHistory(doc: Document, history: BrowserHistory): { readonly outcome: SourceOpenOutcome; readonly dispose: () => void } {
  const view = history.read();
  if (view.outcome.status !== 'presented') return { outcome: view.outcome, dispose: () => {} };
  const host = doc.createElement('aside'); host.dataset.icommentHistory = 'frozen';
  host.style.cssText = 'position:fixed;left:20px;top:20px;z-index:2147483647;width:min(440px,90vw);max-height:80vh;overflow:auto';
  const shadow = host.attachShadow({ mode: 'closed' }), panel = doc.createElement('section'), title = doc.createElement('h2'), text = doc.createElement('pre'), gaps = doc.createElement('pre'), close = doc.createElement('button');
  panel.style.cssText = 'font:14px/1.5 system-ui;background:white;color:#17202a;border:1px solid #9caabc;padding:16px';
  title.textContent = `${view.provenance === 'local' ? '冻结本机历史' : '应用提供的授权历史'} · ${view.scope}`;
  text.textContent = view.text; text.style.cssText = 'white-space:pre-wrap;overflow-wrap:anywhere';
  gaps.textContent = view.gaps.join('\n'); gaps.style.cssText = text.style.cssText;
  const urls: string[] = [];
  panel.append(title, text, gaps);
  for (const attachment of view.attachments) {
    const url = URL.createObjectURL(new Blob([attachment.bytes as Uint8Array<ArrayBuffer>], { type: attachment.manifest.mediaType })); urls.push(url);
    const link = doc.createElement('a'); link.href = url; link.download = attachment.evidenceKey; link.textContent = `冻结附件：${attachment.manifest.mediaType}，${attachment.manifest.byteLength} bytes`;
    panel.append(link, doc.createElement('br'));
  }
  const dispose = () => { host.remove(); for (const url of urls.splice(0)) URL.revokeObjectURL(url); close.onclick = null; };
  close.type = 'button'; close.textContent = '关闭历史'; close.onclick = dispose; panel.append(close); shadow.append(panel); doc.documentElement.append(host);
  return { outcome: view.outcome, dispose };
}
