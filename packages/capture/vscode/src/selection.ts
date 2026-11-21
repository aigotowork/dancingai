/** @aiPurpose Read the original editor generation without importing legacy host composition. */
import type * as Vscode from "vscode";
import type {SourceResult, SourceFailure} from "@icomment/sources";
/** @aiPurpose Retains the command's original editor generation and ordered selection intent. @aiUsage Obtain synchronously with readEditorSelection before awaiting host/UI work; never replace it with a later active editor. */
export type VscodeSelection = {
  readonly document: Vscode.TextDocument;
  readonly version: number;
  readonly anchor: Vscode.Position;
  readonly active: Vscode.Position;
  readonly mode: 'selection' | 'whole';
};


function fail(code: SourceFailure['code'], message: string): { readonly ok: false; readonly error: SourceFailure } {
  return { ok: false, error: { code, message } };
}

function supportedHost(api: typeof Vscode): boolean {
  return api.env.uiKind === api.UIKind.Desktop && !api.env.remoteName;
}

/** @aiPurpose Captures the original document/range/version without asynchronous work. @aiUsage Use for explicit selection or whole-file commands; unsupported views and empty/multiple selections return visible failures. */
export function readEditorSelection(api: typeof Vscode, mode: VscodeSelection['mode'], editor = api.window.activeTextEditor): SourceResult<VscodeSelection> {
  if (!editor) return fail('unavailable', '请先打开普通文本文档。');
  const document = editor.document;
  if (!supportedHost(api) || !['file', 'untitled'].includes(document.uri.scheme)) return fail('unsupported', '本预览仅支持本地桌面的普通文件和未命名文本。');
  const tabInput = api.window.tabGroups.activeTabGroup.activeTab?.input;
  if (api.window.activeTextEditor === editor && tabInput instanceof api.TabInputTextDiff) return fail('unsupported', '此切片不支持 diff，请在普通文本编辑器中预览。');
  if (editor.selections.length !== 1) return fail('unsupported', '请只保留一处选区；本切片不支持多选区。');
  if (mode === 'selection' && editor.selection.isEmpty) return fail('invalid-input', '请先选择文字，或明确执行“临时预览整个文件”。');
  if (mode === 'whole' && !api.workspace.isTrusted) return fail('unsupported', '受限工作区仅允许预览明确选中的文字。');
  const value = { document, version: document.version, anchor: editor.selection.anchor, active: editor.selection.active, mode };
  const validity = checkOriginalSelection(value);
  return validity.ok ? { ok: true, value } : validity;
}

/** @aiPurpose Rejects a closed or changed original editor generation. @aiUsage Recheck after asynchronous capture and immediately before displaying its result. */
export function checkOriginalSelection(selection: VscodeSelection): SourceResult<true> {
  if (selection.document.isClosed) return fail('unavailable', '原文档已关闭；文字未被保存或修改，请重新打开后捕获。');
  if (selection.document.version !== selection.version) return fail('context-changed', '原文档在捕获期间发生变化，请重新捕获；现有文字保持不变。');
  return { ok: true, value: true };
}

