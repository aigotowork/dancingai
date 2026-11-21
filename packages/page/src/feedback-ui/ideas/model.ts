import {validatePromptDraft, promptComments, promptHasComment} from '../context-composer/model.js';
import type {Idea, IdeaLibrary, PromptContent, PromptDraft} from './contracts.js';
export const emptyContent = (): PromptDraft => ({revision: 0, body: '', references: [], nextId: 1});
export const emptyLibrary = (): IdeaLibrary => ({version: 1, revision: 0, ideas: []});
export const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
export function validateLibrary(value: unknown): asserts value is IdeaLibrary {
  const library = value as IdeaLibrary;
  if (!library || library.version !== 1 || !Number.isSafeInteger(library.revision) || library.revision < 0 || !Array.isArray(library.ideas) || library.ideas.length > 1000) throw Error('草稿库格式无效；原数据保留。');
  const ids = new Set<string>();
  for (const idea of library.ideas) {
    if (!idea || typeof idea.id !== 'string' || !idea.id || ids.has(idea.id) || !Array.isArray(idea.tags) || idea.tags.length > 20 || idea.tags.some(t => typeof t !== 'string' || !t.trim() || t.length > 40) || typeof idea.createdAt !== 'string' || typeof idea.updatedAt !== 'string' || idea.source && (typeof idea.source.url !== 'string' || typeof idea.source.title !== 'string')) throw Error('草稿条目格式无效；原数据保留。');
    ids.add(idea.id); validatePromptDraft(idea.content);
  }
}
export function hostname(url?: string): string {try {return url ? new URL(url).hostname : '';} catch {return '';}}
export function relatedTo(idea: Idea, host: string): boolean {return !!host && (hostname(idea.source?.url) === host || promptComments(idea.content).some(comment => comment.references.some(r => hostname(r.context.page.url) === host) || (comment.resources ?? []).some(r => hostname(r.page?.url) === host)));}
export function ideaText(content: PromptContent): string {return promptComments(content).map(comment => comment.body).join('\n');}
export function ideaTitle(idea: Idea): string {return idea.content.title?.trim() || ideaText(idea.content).split(/\r?\n/).find(s => s.trim())?.trim().slice(0, 100) || '未命名草稿';}
export function contentPresent(content: PromptContent): boolean {return !!content.title?.trim() || promptHasComment(content) || !!content.comments?.some(promptHasComment);}
export function filteredIdeas(library: IdeaLibrary, input: {host: string; all: boolean; search: string; tag: string}): Idea[] {
  const search = input.search.trim().toLocaleLowerCase();
  return library.ideas.filter(idea => (input.all || relatedTo(idea, input.host)) && (!input.tag || idea.tags.includes(input.tag)) && (!search || [ideaTitle(idea), ideaText(idea.content), idea.source?.url ?? '', ...idea.tags].join(' ').toLocaleLowerCase().includes(search))).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
