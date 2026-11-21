/** @aiPurpose Bind one native Review tree and resource-aware entry commands to the shared session. */
import type { ReviewApi, ReviewContext, ReviewSessionAccess, ReviewShellActions, ReviewUi } from '../experience/contracts.js';
import { allReadSummary, reviewNodes, type ReviewNode } from './model.js';
import type {EvidenceReference} from '@dancingai/feedback/service';

/** @aiPurpose Create the quiet native shell over the app's single ReviewSession. @aiUsage Activation supplies settings and session authority; disposal releases only this UI, never its borrowed session. */
export function createReviewNavigation(api: ReviewApi, context: ReviewContext, session: ReviewSessionAccess, actions: ReviewShellActions): ReviewUi {
  const changed = new api.EventEmitter<ReviewNode | undefined>();
  let nodes = reviewNodes(session.snapshot());
  let disposed = false;
  const disposables: { dispose(): unknown }[] = [changed];
  const view = api.window.createTreeView<ReviewNode>('icomment.review', {
    canSelectMany: false, showCollapseAll: false,
    treeDataProvider: {
      onDidChangeTreeData: changed.event,
      getChildren: node => node ? node.children ?? [] : nodes,
      getParent: node => nodes.find(parent => parent.children?.some(child => child.id === node.id)),
      getTreeItem: node => {
        const item = new api.TreeItem(node.label, node.children
          ? (node.expanded ? api.TreeItemCollapsibleState.Expanded : api.TreeItemCollapsibleState.Collapsed)
          : api.TreeItemCollapsibleState.None);
        item.id = node.id; item.description = node.description; item.tooltip = node.tooltip ?? node.label;
        item.contextValue = node.context;
        if (node.icon) item.iconPath = new api.ThemeIcon(node.icon);
        if (node.command) item.command = { command: node.command, title: node.label, arguments: node.inputReferences ? [node.inputReferences] : node.address ? [node.address] : [] };
        return item;
      },
    },
  });
  disposables.push(view);

  function sync(): void {
    if (disposed) return;
    const snapshot = session.snapshot();
    nodes = reviewNodes(snapshot);
    view.message = snapshot.readiness === 'ready' ? snapshot.message : undefined;
    view.description = snapshot.readiness === 'ready' ? '阅读与评论' : undefined;
    const contexts = {
      readiness: snapshot.readiness, hasSource: !!snapshot.source,
      allLoaded: snapshot.all.state !== 'idle', allMore: allReadSummary(snapshot).more,
    };
    for (const [key, value] of Object.entries(contexts)) void api.commands.executeCommand('setContext', `icomment.review.${key}`, value);
    syncSelection();
    changed.fire(undefined);
  }

  function syncSelection(): void {
    const selected = api.window.activeTextEditor;
    void api.commands.executeCommand('setContext', 'icomment.review.hasSelection',
      !!selected && ['file', 'untitled'].includes(selected.document.uri.scheme) && !selected.selection.isEmpty);
  }

  async function run(action: () => Promise<unknown>): Promise<unknown> {
    if (disposed) return;
    try { return await action(); }
    catch (error) {
      if (!disposed) {
        view.message = error instanceof Error ? error.message : String(error);
        // Keep a failure visible at the action even when the sidebar is closed.
        if (!view.visible) void api.window.showErrorMessage(`iComment：${view.message}`, '设置').then(choice => {
          if (choice === '设置' && !disposed) void actions.openSettings();
        });
      }
      return undefined;
    }
  }

  async function showAll(more = false): Promise<void> {
    if (session.snapshot().readiness !== 'ready') await session.begin();
    if (session.snapshot().readiness !== 'ready') return;
    await session.loadAll(more);
    const all = nodes.find(node => node.context === 'review.all');
    if (all && !disposed) await view.reveal(all, { expand: true, focus: false, select: false });
  }

  async function openOpinion(input?: unknown): Promise<void> {
    let address = recordAddress(input);
    if (!address) {
      const rows = nodes.flatMap(node => node.children ?? []).filter(node => node.address && node.context === 'review.opinion');
      const unique = [...new Map(rows.map(node => [node.address, node])).values()];
      const picked = await api.window.showQuickPick(unique, { title: '选择意见', matchOnDescription: true });
      address = picked?.address;
    }
    if (address) await session.openDiscussion(address);
  }

  async function showCurrent(input?: unknown): Promise<void> {
    try { await session.begin(resourceUri(api, input)); }
    finally { if (!disposed) await api.commands.executeCommand('icomment.review.focus'); }
  }

  async function help(): Promise<void> {
    const choice = await api.window.showQuickPick([
      { label: '开始阅读与评论', description: '打开侧栏，选中文字后添加评论', action: 'start' },
      { label: '设置', description: '运行环境、评审范围和保存方式', action: 'settings' },
      { label: '查看简短说明', description: '原文旁留言、长文往返与回复', action: 'guide' },
    ], { title: '阅读与评论入门', placeHolder: '从当前文件开始，保存后继续阅读' });
    if (disposed || !choice) return;
    if (choice.action === 'start') await api.commands.executeCommand('icomment.files.start');
    else if (choice.action === 'settings') await actions.openSettings();
    else await api.commands.executeCommand('markdown.showPreview', api.Uri.joinPath(context.extensionUri, 'getting-started.md'));
  }

  const commands: Record<string, (input?: unknown) => Promise<unknown>> = {
    start: showCurrent,
    selectWorkspace: input => session.selectScope(resourceUri(api, input)),
    create: input => session.addComment('selection', resourceUri(api, input)),
    createWhole: input => session.addComment('file', resourceUri(api, input)),
    createDirectory: input => session.addComment('directory', resourceUri(api, input)),
    createProject: input => session.addComment('project', resourceUri(api, input)),
    list: showCurrent,
    refresh: () => session.refresh(), openOpinion, openRecord: input => session.openRecord(recordAddress(input)),
    copyReadingRecipe: input => session.copyReadingRecipe(recordAddress(input)),
    showAll: () => showAll(), loadMore: () => showAll(true), close: () => session.close(),
    showSources: input => session.showSources(Array.isArray(input) ? input as EvidenceReference[] : []),
    help,
  };
  for (const [name, action] of Object.entries(commands)) {
    disposables.push(api.commands.registerCommand(`icomment.files.${name}`, (input?: unknown) => run(() => action(input))));
  }
  // The settings owner registers the public command; the tree scope action borrows its same factory.
  disposables.push(api.commands.registerCommand('icomment.files.scopeSettings', () => run(() => actions.openSettings())));
  disposables.push(session.onDidChange(sync));
  disposables.push(api.window.onDidChangeTextEditorSelection(syncSelection));
  disposables.push(api.window.onDidChangeActiveTextEditor(syncSelection));
  disposables.push(view.onDidChangeVisibility(event => { if (event.visible && session.snapshot().readiness === 'ready') void run(() => session.refresh(false)); }));
  disposables.push(view.onDidExpandElement(event => {
    if (event.element.context === 'review.all' && session.snapshot().all.state === 'idle') void run(() => session.loadAll());
  }));
  sync();
  const ui = { dispose(): void {
    if (disposed) return;
    disposed = true;
    for (const disposable of disposables.reverse()) disposable.dispose();
    void api.commands.executeCommand('setContext', 'icomment.review.readiness', 'closed');
  } };
  context.subscriptions.push(ui);
  return ui;
}

function resourceUri(api: ReviewApi, input: unknown): string | undefined {
  if (input === undefined) return undefined;
  if (typeof input === 'string') return input;
  if (input instanceof api.Uri) return input.toString();
  if (input && typeof input === 'object' && 'resource' in input && typeof input.resource === 'string') return input.resource;
  throw new TypeError('请选择一个本地文件或目录。');
}

function recordAddress(input: unknown): string | undefined {
  if (typeof input === 'string') return input;
  if (input && typeof input === 'object' && 'address' in input && typeof input.address === 'string') return input.address;
  return undefined;
}
