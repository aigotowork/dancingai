/** @aiPurpose Copy frozen editor text and comment identity without owning a data session. */
import {parseInline, inlineRoots, locateInline} from '@dancingai/feedback/inline';
import type {ReviewApi} from './contracts.js';
import type {InlineTextDocument} from '../inline/documents.js';

type Range = InstanceType<ReviewApi['Range']>;
type Symbol = InstanceType<ReviewApi['DocumentSymbol']> | InstanceType<ReviewApi['SymbolInformation']>;
/** @aiPurpose Retain a clipboard request independently of focus. @aiUsage Capture source before asynchronous work; originalFiles are explicit comment carriers. */
export type CopyContext = {
  source?: {document: InlineTextDocument; version: number; path: string; language: string; dirty: boolean; range: Range; text: string};
  details: string[];
  originalFiles?: string[];
};

/** @aiPurpose Freeze exact selected buffer text. @aiUsage Use the original document and normalized range before awaiting UI work. */
export function sourceContext(document: InlineTextDocument, range: Range): CopyContext {
  return {source: {document, version: document.version, path: document.uri.scheme === 'file' ? document.uri.fsPath : document.uri.toString(),
    language: document.languageId, dirty: document.isDirty, range, text: document.getText(range)}, details: []};
}

/** @aiPurpose Preserve arbitrary source text in Markdown. @aiUsage Use a fence longer than every internal backtick run. */
export function codeBlock(text: string, language = ''): string {
  const fence = '`'.repeat(Math.max(3, ...[...text.matchAll(/`+/g)].map(match => match[0].length + 1)));
  return `${fence}${language}\n${text}${text.endsWith('\n') ? '' : '\n'}${fence}`;
}

/** @aiPurpose Report inclusive one-based selected lines. @aiUsage A terminal line-start is excluded unless the range is empty. */
export function lineLabel(range: Range): string {
  const first = range.start.line + 1;
  const last = range.end.line + (range.end.character === 0 && !range.isEmpty ? 0 : 1);
  return first === last ? `${first}` : `${first}-${last}`;
}

/** @aiPurpose Match source selection to a comment range. @aiUsage Ranges are half-open; a caret at the end belongs outside. */
export function overlaps(range: Range, target: Range): boolean {
  return range.isEmpty ? target.contains(range.start) && !range.start.isEqual(target.end)
    : range.start.isBefore(target.end) && target.start.isBefore(range.end);
}

/** @aiPurpose Resolve selected comment tokens and their source. @aiUsage Reuse inline parsing without starting a session; an explicit missing ID fails. */
export function inlineContexts(api: ReviewApi, document: InlineTextDocument, range?: Range, id?: string): CopyContext[] {
  if (document.languageId !== 'markdown') return [];
  const parsed = parseInline(document.getText());
  if (!parsed.records.length) return [];
  if (!parsed.complete || parsed.diagnostics.length) {
    if (id) throw new Error('文件内评论不完整或有格式错误，请修复后复制评论上下文。');
    return [];
  }
  const roots = inlineRoots(parsed.records);
  const selected = new Set<string>();
  if (id) { const root = roots.get(id); if (!root) throw new Error('原评论已变化，请重新选择。'); selected.add(root); }
  const nativeRange = (start: number, end: number) => new api.Range(document.positionAt(start), document.positionAt(end));
  if (range) for (const record of parsed.records) {
    if (record.placeholder) continue;
    const location = locateInline(parsed, record.selector);
    if (overlaps(range, nativeRange(record.start, record.end)) || !record.reply && location.kind === 'located' && overlaps(range, nativeRange(location.start, location.end))) selected.add(roots.get(record.id)!);
  }
  return [...selected].map(root => {
    const record = parsed.records.find(item => item.id === root)!;
    const location = locateInline(parsed, record.selector);
    const target = location.kind === 'located' ? nativeRange(location.start, location.end) : nativeRange(record.start, record.end);
    const context = sourceContext(document, target);
    context.details.push(`评论方式: 文件内\n讨论 ID: ${root}${id && id !== root ? `\n选中消息 ID: ${id}` : ''}`);
    if (location.kind !== 'located') context.details.push(location.kind === 'file' ? '评论对象: 整个文件；上方行号为评论记录位置。' : '引用未能唯一定位；上方行号为评论记录位置。');
    if (record.selector.kind === 'exact' && location.kind !== 'located') context.details.push('保留引用:\n' + codeBlock(record.selector.exact));
    if (record.selector.kind === 'edges') context.details.push('片段引用（仅首尾是保留引用）:\n' + codeBlock(`${record.selector.head} … ${record.selector.tail}`));
    for (const message of parsed.records.filter(item => roots.get(item.id) === root && !item.placeholder)) {
      context.details.push(`评论地址: ${document.uri.fsPath}#${message.id}\n消息 ID: ${message.id}\n评论记录行: ${lineLabel(nativeRange(message.start, message.end))}\n作者: ${message.author ?? '未知'}${message.reply ? `\n回复: ${message.reply}` : `\n状态: ${message.status}`}\n\n${codeBlock(message.body, 'markdown')}`);
    }
    return context;
  });
}

function symbolPath(symbols: readonly Symbol[], range: Range, uri: string): string[] {
  for (const symbol of symbols) {
    const own = 'range' in symbol ? symbol.range : symbol.location.uri.toString() === uri ? symbol.location.range : undefined;
    if (!own?.contains(range)) continue;
    if ('children' in symbol) return [symbol.name, ...symbolPath(symbol.children, range, uri)];
    return [symbol.containerName, symbol.name].filter(Boolean);
  }
  return [];
}

async function hierarchy(api: ReviewApi, source: NonNullable<CopyContext['source']>): Promise<string> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const symbols = await Promise.race([
      Promise.resolve(api.commands.executeCommand<Symbol[]>('vscode.executeDocumentSymbolProvider', source.document.uri)).catch(() => []),
      new Promise<Symbol[]>(resolve => {timer = setTimeout(() => resolve([]), 800);}),
    ]);
    if (source.document.version !== source.version) return '';
    const end = source.range.end.character === 0 && !source.range.isEmpty
      ? source.document.lineAt(source.range.end.line - 1).range.end : source.range.end;
    return symbolPath(symbols ?? [], new api.Range(source.range.start, end), source.document.uri.toString()).join(' > ');
  } finally {if (timer) clearTimeout(timer);}
}

/** @aiPurpose Resolve optional symbols and copy the frozen context. @aiUsage Only the clipboard is written; unavailable symbols never prevent copying. */
export async function copyContexts(api: ReviewApi, contexts: CopyContext[]): Promise<void> {
  const parts = await Promise.all(contexts.map(async ({source, details, originalFiles}) => {
    const originals = await Promise.all((originalFiles ?? []).map(async file => {
      const document = await api.workspace.openTextDocument(api.Uri.file(file));
      return `full comment: ${file}${document.isDirty ? '(not saved)' : ''}\n\n${codeBlock(document.getText(), document.languageId)}`;
    }));
    details = [...details, ...originals];
    if (!source) return details.join('\n\n');
    const path = await hierarchy(api, source);
    return [`source: ${source.path}:L${lineLabel(source.range)}${path ? ` path: ${path}` : ''}`,
      codeBlock(source.text, source.language), ...details].join('\n\n');
  }));
  await api.env.clipboard.writeText(parts.join('\n\n---\n\n'));
  api.window.setStatusBarMessage('iComment：已复制上下文', 2500);
}
