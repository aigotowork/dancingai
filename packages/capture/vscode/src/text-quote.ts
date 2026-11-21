/** @aiPurpose Samples a bounded quote and surrounding dirty-buffer text without historical capture or persistence. */
import type * as Vscode from 'vscode';
import type { SourceResult } from '@icomment/sources';
import { checkOriginalSelection, type VscodeSelection } from './selection.js';

/** @aiPurpose Carries sampled editor text and its actual generation. @aiUsage Context is omitted in restricted workspaces; exact text is never shortened. */
export type EditorTextQuote = {
  readonly quote: { readonly type: 'text-quote'; readonly exact: string; readonly prefix?: string; readonly suffix?: string };
  readonly documentVersion: number;
  readonly isDirty: boolean;
  readonly contextLimitedBy: 'workspace-trust' | null;
};

/** @aiPurpose Reads the original selection with bounded Unicode context. @aiUsage Call synchronously after readEditorSelection; defaults are 120 code points per side and 1 MiB UTF-8 for exact text. */
export function readEditorTextQuote(api: typeof Vscode, selection: VscodeSelection, options: { contextCharacters?: number; maxSelectionBytes?: number } = {}): SourceResult<EditorTextQuote> {
  const validity = checkOriginalSelection(selection);
  if (!validity.ok) return validity;
  const context = options.contextCharacters ?? 120, budget = options.maxSelectionBytes ?? 1024 * 1024;
  const fail = (message: string): SourceResult<never> => ({ ok: false, error: { code: 'invalid-input', message } });
  if (!Number.isSafeInteger(context) || context < 0 || context > 4096 || !Number.isSafeInteger(budget) || budget < 1) return fail('Quote context must be 0..4096 code points and the selection byte budget must be positive.');
  if (api.env.uiKind !== api.UIKind.Desktop || api.env.remoteName || !['file', 'untitled'].includes(selection.document.uri.scheme)) return { ok: false, error: { code: 'unsupported', message: 'Quote sampling requires an ordinary local text document.' } };
  if (selection.mode !== 'selection') return fail('A text quote requires an explicit nonempty selection.');
  const { document, anchor, active } = selection;
  if (!document.validatePosition(anchor).isEqual(anchor) || !document.validatePosition(active).isEqual(active)) return fail('The selection is outside the original document.');
  const offsets = [document.offsetAt(anchor), document.offsetAt(active)].sort((a, b) => a - b);
  const start = offsets[0]!, end = offsets[1]!;
  if (start === end || end - start > budget) return fail('Select nonempty text within the quote budget.');
  const exact = document.getText(new api.Range(anchor, active));
  if (Buffer.byteLength(exact, 'utf8') > budget) return fail('The selected text exceeds the UTF-8 quote budget.');
  const trusted = api.workspace.isTrusted;
  const prefix = trusted && context ? Array.from(document.getText(new api.Range(document.positionAt(Math.max(0, start - context * 2)), document.positionAt(start)))).slice(-context).join('') : '';
  const suffix = trusted && context ? Array.from(document.getText(new api.Range(document.positionAt(end), document.positionAt(end + context * 2)))).slice(0, context).join('') : '';
  return { ok: true, value: { quote: { type: 'text-quote', exact, ...(prefix ? { prefix } : {}), ...(suffix ? { suffix } : {}) }, documentVersion: selection.version, isDirty: document.isDirty, contextLimitedBy: trusted ? null : 'workspace-trust' } };
}
