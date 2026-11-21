/** @aiPurpose Bind shared inline plans to actual versioned VSCode buffers without saving or touching disk. */
import {parseInline, applyInlinePlan} from '@dancingai/feedback/inline';
import type {InlineDocument, InlinePlan} from '@dancingai/feedback/inline';
import type {ReviewApi} from '../experience/contracts.js';
/** @aiPurpose Borrow the original editor document. @aiUsage It is not replaceable by a path-only disk read. */
export type InlineTextDocument = NonNullable<ReviewApi['window']['activeTextEditor']>['document'];
/** @aiPurpose Project only the selected in-buffer observation. @aiUsage Dirty data is never advertised as a saved file observation. */
export type InlineSnapshot = {document: InlineTextDocument; parsed: InlineDocument; version: number; dirty: boolean};
/** @aiPurpose Own finite buffer edits under the existing ReviewSession. @aiUsage Admission and generation are supplied by the session; close drains accepted editor work. */
export class InlineDocuments {
  private readonly cache = new Map<string, InlineSnapshot>();
  private lane: Promise<unknown> = Promise.resolve();
  private stopped = false;
  constructor(private readonly api: ReviewApi) {}
  supported(document: InlineTextDocument): boolean { return document.uri.scheme === 'file' && document.languageId === 'markdown' && /\.(md|markdown)$/i.test(document.uri.fsPath); }
  admit(document: InlineTextDocument): void {
    if (this.stopped || !this.api.workspace.isTrusted || this.api.env.remoteName || this.api.env.uiKind !== this.api.UIKind.Desktop) throw new Error('文件内评论需要受信任的本地桌面窗口。');
    if (!this.supported(document) || document.isClosed) throw new Error('请打开已保存路径的 Markdown 文件；未保存的正文改动可以评论。');
  }
  read(document: InlineTextDocument): InlineSnapshot {
    this.admit(document);
    const key = document.uri.toString(), cached = this.cache.get(key);
    const value = cached?.version === document.version ? {...cached, dirty: document.isDirty} : {document, parsed: parseInline(document.getText()), version: document.version, dirty: document.isDirty};
    this.cache.delete(key); this.cache.set(key, value);
    if (this.cache.size > 8) this.cache.delete(this.cache.keys().next().value!);
    return value;
  }
  async apply(document: InlineTextDocument, version: number, plan: InlinePlan, admitted: () => boolean): Promise<void> {
    const operation = this.lane.then(async () => {
      this.admit(document);
      if (!admitted() || document.version !== version || document.getText() !== plan.original) throw new Error('原文或评审范围已变化，旧修改未应用，正文仍保留。');
      const expected = applyInlinePlan(document.getText(), plan);
      const original = this.api.window.visibleTextEditors?.find(editor => editor.document === document);
      const editor = await this.api.window.showTextDocument(document, {preview: false, viewColumn: original?.viewColumn ?? this.api.ViewColumn?.One});
      this.admit(document);
      if (!admitted() || document.version !== version || document.getText() !== plan.original) throw new Error('原文已变化，请重新提交；旧修改未应用。');
      const applied = await editor.edit(edit => {
        for (const replacement of plan.edits) edit.replace(new this.api.Range(document.positionAt(replacement.start), document.positionAt(replacement.end)), replacement.text);
      }, {undoStopBefore: true, undoStopAfter: true}).then(value => value, () => { throw new InlineAppliedError('编辑器应答未确认；请检查原文，不会重复写入。'); });
      if (!applied) throw new Error('原文编辑未应用；草稿仍保留，请检查文档后重试。');
      // Later edits may already have arrived. Do not replay an applied operation to "repair" them.
      if (document.getText() !== expected) throw new InlineAppliedError('评论编辑已应用，但原文又发生变化；请检查原文，不会重复写入。');
      this.cache.delete(document.uri.toString());
    });
    this.lane = operation.catch(() => undefined); return operation;
  }
  async close(): Promise<void> { this.stopped = true; await this.lane; this.cache.clear(); }
}
/** @aiPurpose Distinguish confirmed editor effects from pre-application refusal. @aiUsage Retain the locator and never retry creation automatically. */
export class InlineAppliedError extends Error {}
