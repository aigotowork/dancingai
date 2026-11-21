/** @aiPurpose Preserve original editor/Git text as bounded standard Feedback Resources. */
import {createHash} from 'node:crypto';
import type {GitSelection, VscodeGitComparison} from '@icomment/sources/vscode/current';
import type {JsonObject, CurrentTextQuote} from '@dancingai/feedback/model';
import type {ReviewApi} from './contracts.js';

/** @aiPurpose Carry the sampled bytes across the private JSON child boundary. @aiUsage text is original UTF-8 representation, never re-read at save time; source grants no navigation authority. */
export type OriginalMaterial = {name: string; text: string; source: JsonObject};
/** @aiPurpose Sample a local buffer before any asynchronous UI. @aiUsage Untitled has no filesystem identity; dirty text never claims disk bytes. */
export function bufferMaterial(document: NonNullable<ReviewApi['window']['activeTextEditor']>['document']): OriginalMaterial {
  if (!['file', 'untitled'].includes(document.uri.scheme)) throw new Error('只能读取本机文件或未保存文档。');
  const text = document.getText();
  if (Buffer.byteLength(text) > 1024 * 1024) throw new Error('原 buffer 超过 1 MiB；请缩小文档后明确重新采集。');
  return {name: 'editor-buffer.txt', text, source: {schema: 'harness.editor-buffer/1', uri: document.uri.toString(),
    documentVersion: document.version, dirty: document.isDirty, untitled: document.isUntitled,
    languageId: document.languageId, representation: 'VSCode text buffer UTF-8', fingerprint: fingerprint(text)}};
}
/** @aiPurpose Freeze both proven Git sides and the selected hunk. @aiUsage Capture validates mutable inputs now; later saves keep this original observation even when the current file changes. */
export async function gitMaterials(controller: VscodeGitComparison, selection: GitSelection): Promise<{materials: OriginalMaterial[]; quote: CurrentTextQuote; start: number; end: number}> {
  await controller.validate(selection);
  const {comparison: c, side, hunk} = selection, range = side === 'base' ? hunk.oldRange : hunk.newRange;
  if (!range) throw new Error('所选侧没有 hunk 文字。');
  const selected = c[side], starts = [0];
  for (let i = 0; i < selected.text.length; i++) if (selected.text[i] === '\n') starts.push(i + 1);
  const start = starts[range.startLine - 1]!, end = starts[range.endLine] ?? selected.text.length;
  const quote: CurrentTextQuote = {type: 'text-quote', exact: selected.text.slice(start, end), prefix: selected.text.slice(Math.max(0, start - 120), start), suffix: selected.text.slice(end, end + 120)};
  const materials = [selected, c[side === 'base' ? 'head' : 'base']].map(value => ({name: `git-${value.side}.txt`, text: value.text, source: {
    schema: 'harness.editor-git/1', comparisonId: c.id, repository: c.repository, side: value.side, kind: value.input.kind,
    path: value.input.path, commit: value.commit ?? null, blob: value.blob ?? null, fingerprint: value.fingerprint,
    representation: value.representation, selectedSide: side, sameResourceConfirmed: true, atomicPair: false,
    hunk: {key: hunk.key, text: hunk.text, oldRange: hunk.oldRange ? {startLine: hunk.oldRange.startLine, endLine: hunk.oldRange.endLine} : null, newRange: hunk.newRange ? {startLine: hunk.newRange.startLine, endLine: hunk.newRange.endLine} : null},
  }}));
  return {materials, quote, start, end};
}
function fingerprint(text: string): string { return `sha256:${createHash('sha256').update(text).digest('hex')}`; }
