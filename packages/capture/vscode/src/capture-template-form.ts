/** @aiPurpose Composes built-in fields with native inputs while retaining cancelled or invalid working values. */
import type * as Vscode from 'vscode';
import { CAPTURE_TEMPLATES, captureFieldError, generateCaptureTemplate } from './capture-templates.js';
import type { CaptureTemplate } from './capture-templates.js';

/** @aiPurpose Keeps each template's working fields separate from the currently applied body. @aiUsage Own this state in one capture draft until it is closed or frozen. */
export type CaptureFormDraft = { text: string; template?: CaptureTemplate; fields: Record<string, Record<string, string>> };

function input(api: typeof Vscode, field: typeof CAPTURE_TEMPLATES[number]['fields'][number], values: Record<string, string>, title: string, signal: AbortSignal): Promise<boolean> {
  if (signal.aborted) return Promise.resolve(false);
  return new Promise(resolve => {
    const box = api.window.createInputBox();
    box.title = title; box.prompt = `${field.label}${field.required ? '（必填）' : '（可选，可留空）'} · Escape 保留输入`; box.ignoreFocusOut = true;
    box.value = values[field.id] ?? '';
    box.validationMessage = captureFieldError(field, box.value);
    let finished = false;
    const finish = (accepted: boolean) => {
      if (finished) return; finished = true;
      signal.removeEventListener('abort', cancel); for (const disposable of listeners) disposable.dispose(); box.dispose(); resolve(accepted);
    };
    const cancel = () => finish(false);
    const listeners = [
      box.onDidChangeValue(value => { values[field.id] = value; box.validationMessage = captureFieldError(field, value); }),
      box.onDidAccept(() => { values[field.id] = box.value; const error = captureFieldError(field, box.value); box.validationMessage = error; if (!error) finish(true); }),
      box.onDidHide(cancel),
    ];
    signal.addEventListener('abort', cancel, { once: true }); box.show();
  });
}

/** @aiPurpose Applies an explicitly selected form without saving or submitting anything. @aiUsage Call exclusively for an unfrozen draft; checkCurrent rejects late effects after disposal or replacement. */
export async function composeCaptureBody(api: typeof Vscode, draft: CaptureFormDraft, signal: AbortSignal, checkCurrent: () => void): Promise<void> {
  const selected = await api.window.showQuickPick([
    { label: '自由文本', description: '默认；保留当前正文', id: '' },
    ...CAPTURE_TEMPLATES.map(schema => ({ label: schema.label, description: '填写字段并生成可编辑正文', id: schema.id })),
  ], { title: '批注表达方式（不保存，不提交 Review）' });
  if (!selected || signal.aborted) return; checkCurrent();
  if (!selected.id) { delete draft.template; return; }
  const schema = CAPTURE_TEMPLATES.find(value => value.id === selected.id)!;
  const values = draft.fields[schema.id] ??= {};
  for (const [index, field] of schema.fields.entries()) {
    if (!await input(api, field, values, `${schema.label} · ${index + 1}/${schema.fields.length}`, signal)) return;
    checkCurrent();
  }
  const generated = generateCaptureTemplate(schema.id, values);
  if (draft.text && !await api.window.showWarningMessage('用本次模板生成的正文替换当前正文？已填写字段仍会保留；生成后可继续编辑正文。', { modal: true }, '替换当前正文')) return;
  if (signal.aborted) return; checkCurrent();
  draft.text = generated.text; draft.template = generated.template;
}
