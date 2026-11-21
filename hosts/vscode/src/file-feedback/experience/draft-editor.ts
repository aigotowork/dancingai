/** @aiPurpose Offers explicitly expanded native Markdown drafts with target, save and return controls. */
import {reviewEditorColumn} from './editor-column.js';
import type { ReviewApi, ReviewContext, ReviewUi } from './contracts.js';

type Document = NonNullable<ReviewApi['window']['activeTextEditor']>['document'];
type DraftEntry = { key: string; document: Document; body: string; savedCopy?: string; title: string; verb?: string; save(body: string): Promise<void>; back(): Promise<void> };

/** @aiPurpose Owns only expanded text editor resources, not business writes. @aiUsage The supplied save callback retains the original draft/session identity; Cmd/Ctrl+S is unchanged. */
export class DraftEditor implements ReviewUi {
  private readonly entries = new Map<string, DraftEntry>();
  private readonly opening = new Map<string, Promise<void>>();
  private readonly subscriptions: { dispose(): unknown }[] = [];
  private readonly contextKey: string;
  private disposed = false;
  constructor(private readonly api: ReviewApi, context: ReviewContext, namespace = 'icomment.files', verb = '保存评论') {
    this.contextKey = namespace === 'icomment.files' ? 'icomment.review.longDraft' : `${namespace}.longDraft`;
    this.subscriptions.push(api.commands.registerCommand(`${namespace}.draft.save`, async () => {
      const entry = this.active(); if (entry) await entry.save(entry.document.getText());
    }), api.commands.registerCommand(`${namespace}.draft.return`, async () => {
      const entry = this.active(); if (entry) await entry.back();
    }), api.languages.registerCodeLensProvider({ scheme: 'untitled', language: 'markdown' }, {
      provideCodeLenses: document => {
        const entry = this.entries.get(document.uri.toString());
        return entry ? [new api.CodeLens(new api.Range(0, 0, 0, 0), { title: `${entry.verb ?? verb} · ${entry.title}`, command: `${namespace}.draft.save` }), new api.CodeLens(new api.Range(0, 0, 0, 0), { title: '返回原文讨论（保留草稿）', command: `${namespace}.draft.return` })] : [];
      },
    }), api.window.onDidChangeActiveTextEditor(editor => {
      void api.commands.executeCommand('setContext', this.contextKey, !!editor && this.entries.has(editor.document.uri.toString()));
    }), api.workspace.onDidChangeTextDocument(event => {
      const entry = this.entries.get(event.document.uri.toString());
      if (entry && event.contentChanges.length) {
        const body = event.document.getText();
        // Save As resets and closes the old untitled model after saving the copy.
        entry.body = body === '' && entry.savedCopy !== undefined ? entry.savedCopy : body;
        entry.savedCopy = undefined;
      }
    }), api.workspace.onDidSaveTextDocument(document => {
      const entry = this.active();
      if (entry && document !== entry.document && document.getText() === entry.body) entry.savedCopy = entry.body;
    }));
    context.subscriptions.push(...this.subscriptions);
  }
  async open(key: string, title: string, body: string, save: DraftEntry['save'], back: DraftEntry['back'], verb?: string): Promise<void> {
    const pending = this.opening.get(key); if (pending) return pending;
    const opening = this.show(key, title, body, save, back, verb);
    this.opening.set(key, opening);
    try {await opening;} finally {this.opening.delete(key);}
  }
  private async show(key: string, title: string, body: string, save: DraftEntry['save'], back: DraftEntry['back'], verb?: string): Promise<void> {
    if (this.disposed) return;
    const existing = [...this.entries.values()].find(entry => entry.key === key && !entry.document.isClosed);
    if (existing) { await this.api.window.showTextDocument(existing.document, { preview: false, viewColumn: reviewEditorColumn(this.api, existing.document.uri, true) }); return; }
    // A path-bearing untitled URI binds Save to that filesystem path. Use an
    // unassociated draft so ordinary Save asks the user for a destination.
    const retained = this.body(key) ?? body;
    const document = await this.api.workspace.openTextDocument({language: 'markdown', content: retained});
    if (this.disposed) return;
    for (const [uri, entry] of this.entries) if (entry.key === key) this.entries.delete(uri);
    this.entries.set(document.uri.toString(), { key, title, body: retained, document, save, back, verb });
    await this.api.window.showTextDocument(document, { preview: false, viewColumn: reviewEditorColumn(this.api, document.uri, true) });
    await this.api.commands.executeCommand('setContext', this.contextKey, true);
  }
  body(key: string): string | undefined { const entry = [...this.entries.values()].find(entry => entry.key === key); return entry && (entry.document.isClosed ? entry.body : entry.document.getText()); }
  dispose(): void { this.disposed = true; for (const item of this.subscriptions.splice(0)) item.dispose(); this.entries.clear(); }
  private active(): DraftEntry | undefined { return this.entries.get(this.api.window.activeTextEditor?.document.uri.toString() ?? ''); }
}
