/** @aiPurpose Owns explicitly opened Git comparisons and immutable side/hunk selection capabilities in the local desktop host. */
import { randomUUID, createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import * as fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type * as Vscode from 'vscode';
import type { LineRange } from '@dancingai/feedback/history-model';
import type { SourceDescriptor } from '@icomment/sources';
import { SOURCE_SDK_CONTRACT_VERSION } from '@icomment/sources';

const run = promisify(execFile);
const LIMIT = 1024 * 1024;
const digest = (text: string) => `sha256:${createHash('sha256').update(text).digest('hex')}`;
type Repository = { readonly rootUri: Vscode.Uri; getCommit(ref: string): Promise<{ hash: string }> };
type GitApi = { readonly git: { readonly path: string }; openRepository(uri: Vscode.Uri): Promise<Repository | null> };

/** @aiPurpose Names one requested source without treating index/worktree labels as immutable commits. @aiUsage Paths are explicit repository-relative regular UTF-8 files; absent, binary, symlink and conflicted inputs are rejected. */
export type GitSideRequest = { readonly kind: 'commit'; readonly ref: string; readonly path: string } | { readonly kind: 'index' | 'working-tree'; readonly path: string };
/** @aiPurpose Requires explicit old/new comparison lineage and resource correspondence. @aiUsage Confirm renamed paths refer to the same intended resource; this never supplies a canonical ResourceId. */
export type GitComparisonRequest = { readonly repository: Vscode.Uri; readonly base: GitSideRequest; readonly head: GitSideRequest; readonly sameResourceConfirmed: boolean };
/** @aiPurpose Retains exact captured text and side-local provenance. @aiUsage Mutable inputs have a content fingerprint and never acquire a commit identity. */
export type GitFrozenSide = { readonly side: 'base' | 'head'; readonly input: GitSideRequest; readonly text: string; readonly fingerprint: string; readonly commit?: string; readonly blob?: string; readonly representation: string; readonly uri: Vscode.Uri };
/** @aiPurpose Keeps a hunk and both actual line ranges together. @aiUsage A zero-count side has no selectable lines, and is represented by an absent range. */
export type GitHunk = { readonly key: number; readonly text: string; readonly oldRange?: LineRange; readonly newRange?: LineRange };
/** @aiPurpose Exposes the owned comparison witness without accepting reconstructed objects as authority. @aiUsage Use select on the same live controller; text and request metadata are frozen. */
export type GitComparison = { readonly id: string; readonly repository: string; readonly folderUri: string; readonly base: GitFrozenSide; readonly head: GitFrozenSide; readonly hunks: readonly GitHunk[] };
/** @aiPurpose Represents an explicit side and hunk selected from a retained comparison. @aiUsage Only the issuing controller accepts this token; native focus alone never creates it. */
export type GitSelection = { readonly comparison: GitComparison; readonly side: 'base' | 'head'; readonly hunk: GitHunk };
/** @aiPurpose Provides the same guarded comparison route to commands and actual-host tests. @aiUsage Close the owned tabs/providers on host disposal; check again after asynchronous capture. */
export type VscodeGitComparison = Vscode.Disposable & {
  readonly descriptor: SourceDescriptor;
  open(request: GitComparisonRequest): Promise<GitComparison>;
  select(comparison: GitComparison, side: 'base' | 'head', hunkKey: number): GitSelection;
  validate(selection: GitSelection): Promise<void>;
  active(): GitComparison | undefined;
  close(): Promise<void>;
};

function filePath(value: string): string {
  if (!value || value.length > 4096 || /[\u0000-\u001f\\]/.test(value) || path.posix.isAbsolute(value) || value.split('/').some(s => !s || s === '..' || s === '.')) throw new Error('请选择仓库内明确的相对文件路径。');
  return value;
}
function decode(bytes: Uint8Array): string {
  if (bytes.byteLength > LIMIT) throw new Error('单侧超过 1 MiB；尚未捕获，请明确选择普通文字降级。');
  const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  if (text.includes('\0')) throw new Error('二进制内容不支持 Git 文字捕获。');
  return text;
}
function range(start: string, count = '1'): LineRange | undefined {
  return Number(count) > 0 ? Object.freeze({ startLine: Number(start), endLine: Number(start) + Number(count) - 1 }) : undefined;
}

/** @aiPurpose Parses only Git's documented unified hunk headers from the frozen pair. @aiUsage The patch is generated from owned text files with external diff and text conversion disabled. */
export function parseGitHunks(patch: string): readonly GitHunk[] {
  const starts = [...patch.matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@.*$/gm)];
  return starts.map((m, key) => Object.freeze({
    key, text: patch.slice(m.index, starts[key + 1]?.index ?? patch.length),
    ...(range(m[1]!, m[2]) ? { oldRange: range(m[1]!, m[2]) } : {}),
    ...(range(m[3]!, m[4]) ? { newRange: range(m[3]!, m[4]) } : {}),
  }));
}

/** @aiPurpose Uses public Git API v1 reads and native readonly diffs to establish owned provenance. @aiUsage Arbitrary existing tabs, remote/web hosts and untrusted workspaces are deliberately unsupported. */
export function createVscodeGitComparison(api: typeof Vscode, sourceVersion: string, options: { readonly temporaryDirectory?: string } = {}): VscodeGitComparison {
  const scheme = `icomment-git-${randomUUID()}`;
  let disposed = false, generation = 0;
  const documents = new Map<string, string>();
  const pending = new Set<Promise<unknown>>();
  let closing: Promise<void> | undefined;
  const held = new Map<GitComparison, { checks: Array<() => Promise<void>> }>();
  const selections = new WeakSet<GitSelection>();
  const registration = api.workspace.registerTextDocumentContentProvider(scheme, { provideTextDocumentContent: uri => documents.get(uri.toString()) ?? '比较已释放。' });
  const tabChanges = api.window.tabGroups.onDidChangeTabs(event => {
    for (const tab of event.closed) {
      const input = tab.input;
      if (!(input instanceof api.TabInputTextDiff) || input.original.scheme !== scheme) continue;
      for (const c of held.keys()) if (c.base.uri.toString() === input.original.toString() && c.head.uri.toString() === input.modified.toString()) {
        held.delete(c); documents.delete(c.base.uri.toString()); documents.delete(c.head.uri.toString());
      }
    }
  });
  function available() {
    if (disposed || !api.workspace.isTrusted || api.env.uiKind !== api.UIKind.Desktop || api.env.remoteName) throw new Error('Git 比较仅支持活动、受信任的本机桌面会话；正文已保留。');
  }
  function track<T>(operation: Promise<T>): Promise<T> {
    pending.add(operation);
    void operation.then(() => pending.delete(operation), () => pending.delete(operation));
    return operation;
  }
  const descriptor: SourceDescriptor = {
    sourceVersion, sdkContractVersion: SOURCE_SDK_CONTRACT_VERSION,
    profile: { sourceType: 'vscode', version: 'git-1', targetKinds: ['text', 'whole-resource', 'diff'], selectorTypes: ['text-quote', 'text-position', 'line-range', 'path', 'diff-hunk'], evidenceKinds: ['inline-text', 'structured', 'blob'], canResolve: false, canCaptureFullRevision: true },
    operations: { capture: { status: 'conditional', description: '明确打开的本机 Git 比较；显式侧和 hunk；冻结两侧文字。' }, resolve: { status: 'unsupported', description: '当前资源须独立明确关联，不按 Git 路径推断。' }, open: { status: 'conditional', description: '精确历史使用已保存的两侧独立证据。' } },
  };
  const controller: VscodeGitComparison = {
    descriptor,
    open(request) {
      const operation = (async () => {
      available();
      if (held.size >= 8) throw new Error('最多保留 8 个比较；请先关闭已处理的比较。');
      const epoch = ++generation;
      if (request.repository.scheme !== 'file' || request.repository.authority || request.sameResourceConfirmed !== true) throw new Error('请明确确认本机仓库和两条路径代表同一预期资源；不能自动推断重命名身份。');
      const folder = api.workspace.getWorkspaceFolder(request.repository);
      if (!folder) throw new Error('请选择当前工作区中的 Git 仓库。');
      const extension = api.extensions.getExtension<{ getAPI(version: number): GitApi }>('vscode.git');
      if (!extension) throw new Error('内置 Git 扩展不可用；正文已保留。');
      const git = (await extension.activate()).getAPI(1);
      const repo = await git.openRepository(request.repository);
      if (!repo || repo.rootUri.toString() !== request.repository.toString()) throw new Error('选定路径不是所打开 Git 仓库的精确根。');
      const repository = await fs.realpath(repo.rootUri.fsPath);
      const checks: Array<() => Promise<void>> = [];
      const execute = async (args: string[]) => (await run(git.git.path, ['--literal-pathspecs', '-C', repository, ...args], { encoding: 'buffer', maxBuffer: LIMIT + 65536, timeout: 10000 })).stdout;
      const effectiveRoot = (await execute(['rev-parse', '--show-toplevel'])).toString('utf8').trim();
      if (await fs.realpath(effectiveRoot) !== repository) throw new Error('Git 的实际仓库根与明确选择不一致；不修改继承环境。');
      async function acquire(side: 'base' | 'head', requested: GitSideRequest): Promise<GitFrozenSide> {
        if (!['commit', 'index', 'working-tree'].includes(requested.kind)) throw new Error('不支持的 Git 输入类型。');
        const input = Object.freeze({ ...requested, path: filePath(requested.path) });
        let text: string, commit: string | undefined, blob: string | undefined, representation: string;
        if (input.kind === 'commit') {
          if (!input.ref || input.ref.startsWith('-') || /[\s:\u0000]/.test(input.ref)) throw new Error('无效的明确提交引用。');
          commit = (await repo!.getCommit(input.ref)).hash;
          if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(commit)) throw new Error('Git 未返回不可变提交对象。');
          const listing = (await execute(['ls-tree', '-z', commit, '--', input.path])).toString('utf8');
          const object = listing.match(/^100(?:644|755) blob ([a-f0-9]+)\t/);
          if (!object || listing.split('\0').filter(Boolean).length !== 1) throw new Error('提交侧路径缺失或不是普通文件；不伪造空侧。');
          blob = object[1]!;
          text = decode(await execute(['cat-file', 'blob', blob]));
          representation = 'exact Git blob UTF-8 bytes';
        } else if (input.kind === 'index') {
          const read = async () => {
            const entries = (await execute(['ls-files', '--stage', '-z', '--', input.path])).toString('utf8').split('\0').filter(Boolean);
            const entry = entries[0]?.match(/^100(?:644|755) ([a-f0-9]+) 0\t/);
            if (entries.length !== 1 || !entry) throw new Error('索引路径缺失、冲突或不是普通文件。');
            return { blob: entry[1]!, text: decode(await execute(['cat-file', 'blob', entry[1]!])) };
          };
          const snapshot = await read(); text = snapshot.text; blob = snapshot.blob;
          checks.push(async () => { const next = await read(); if (next.text !== snapshot.text || next.blob !== snapshot.blob) throw new Error('索引在比较后改变；请重新打开比较，正文已保留。'); });
          representation = 'frozen index UTF-8 bytes; sequential observation';
        } else {
          const uri = api.Uri.joinPath(repo!.rootUri, input.path), absolute = uri.fsPath;
          const stat = await fs.lstat(absolute);
          if (await fs.realpath(absolute) !== path.join(repository, input.path) || !stat.isFile()) throw new Error('工作树路径含符号链接或不是普通文件。');
          if (stat.size > LIMIT) throw new Error('工作树文件超过 1 MiB 读取预算；请明确选择普通文字降级。');
          const document = await api.workspace.openTextDocument(uri);
          if (document.offsetAt(document.lineAt(document.lineCount - 1).range.end) > LIMIT) throw new Error('工作树缓冲区超过 1 MiB 读取预算。');
          text = document.getText(); decode(Buffer.from(text, 'utf8'));
          const version = document.version, original = text;
          checks.push(async () => {
            if (document.isClosed || document.version !== version || document.getText() !== original) throw new Error('工作树编辑器在比较后改变；请重新打开比较，正文已保留。');
            if (!document.isDirty && decode(await fs.readFile(absolute)).replace(/^\uFEFF/, '') !== original) throw new Error('工作树磁盘内容已改变；正文已保留。');
          });
          representation = `frozen editor buffer UTF-8; dirty=${document.isDirty}; sequential observation`;
        }
        const uri = api.Uri.from({ scheme, path: `/${epoch}/${side}/${input.path}` });
        return Object.freeze({ side, input, text, fingerprint: digest(text), ...(commit ? { commit } : {}), ...(blob ? { blob } : {}), representation, uri });
      }
      const base = await acquire('base', request.base), head = await acquire('head', request.head);
      if (Buffer.byteLength(base.text) + Buffer.byteLength(head.text) > LIMIT) throw new Error('两侧合计超过 1 MiB；请明确选择普通文字降级。');
      const scratch = await fs.mkdtemp(path.join(options.temporaryDirectory ?? os.tmpdir(), 'icomment-git-patch-'));
      let patch: string;
      try {
        await fs.writeFile(path.join(scratch, 'old'), base.text, { flag: 'wx' });
        await fs.writeFile(path.join(scratch, 'new'), head.text, { flag: 'wx' });
        try { patch = (await run(git.git.path, ['diff', '--no-index', '--no-ext-diff', '--no-textconv', '--no-color', '--text', '--unified=0', '--', path.join(scratch, 'old'), path.join(scratch, 'new')], { encoding: 'utf8', maxBuffer: LIMIT * 3, timeout: 10000 })).stdout; }
        catch (error) { if (!(error && typeof error === 'object' && 'code' in error && error.code === 1 && 'stdout' in error && typeof error.stdout === 'string')) throw error; patch = error.stdout; }
      } finally { await fs.rm(scratch, { recursive: true }); }
      available(); if (epoch !== generation) throw new Error('另一个比较取代了此次请求。');
      for (const check of checks) await check();
      const comparison = Object.freeze({ id: randomUUID(), repository, folderUri: folder.uri.toString(), base, head, hunks: Object.freeze(parseGitHunks(patch)) });
      if (!comparison.hunks.length) throw new Error('两侧没有可选择的文字 hunk。');
      documents.set(base.uri.toString(), base.text); documents.set(head.uri.toString(), head.text);
      held.set(comparison, { checks });
      try { await api.commands.executeCommand('vscode.diff', base.uri, head.uri, `iComment Git · ${base.input.path} ↔ ${head.input.path}`, { preview: false }); }
      catch (error) { held.delete(comparison); documents.delete(base.uri.toString()); documents.delete(head.uri.toString()); throw error; }
      available();
      return comparison;
      })();
      return track(operation);
    },
    active() {
      const input = api.window.tabGroups.activeTabGroup.activeTab?.input;
      if (!(input instanceof api.TabInputTextDiff)) return undefined;
      return [...held.keys()].find(c => c.base.uri.toString() === input.original.toString() && c.head.uri.toString() === input.modified.toString());
    },
    select(comparison, side, hunkKey) {
      available();
      if (!held.has(comparison) || controller.active() !== comparison || !['base', 'head'].includes(side)) throw new Error('无法证明活动比较/所选侧；请显式打开并选择自有比较。');
      const hunk = comparison.hunks.find(h => h.key === hunkKey);
      if (!hunk || !(side === 'base' ? hunk.oldRange : hunk.newRange)) throw new Error('所选侧的此 hunk 没有文字；不能跳到另一侧同一行。');
      const selection = Object.freeze({ comparison, side, hunk }); selections.add(selection); return selection;
    },
    validate(selection) {
      return track((async () => {
      available();
      if (!selections.has(selection) || !held.has(selection.comparison)) throw new Error('比较选择已过期或不属于当前会话。');
      const input = api.window.tabGroups.all.flatMap(g => g.tabs).find(t => t.input instanceof api.TabInputTextDiff && t.input.original.toString() === selection.comparison.base.uri.toString() && t.input.modified.toString() === selection.comparison.head.uri.toString());
      if (!input) throw new Error('原比较已经关闭；正文已保留，请重新打开。');
      for (const check of held.get(selection.comparison)!.checks) await check();
      available();
      if (!held.has(selection.comparison)) throw new Error('原比较在捕获期间关闭；正文已保留。');
      })());
    },
    close() {
      if (closing) return closing;
      disposed = true; generation++;
      const tabs = api.window.tabGroups.all.flatMap(g => g.tabs).filter(t => t.input instanceof api.TabInputTextDiff && t.input.original.scheme === scheme);
      held.clear(); documents.clear(); registration.dispose(); tabChanges.dispose();
      closing = Promise.allSettled([...pending]).then(async () => { if (tabs.length) await api.window.tabGroups.close(tabs, true); });
      return closing;
    },
    dispose() { void controller.close(); },
  };
  return controller;
}
