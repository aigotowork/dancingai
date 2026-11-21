/** @aiPurpose Reuse an existing document tab or review column instead of repeatedly splitting the editor. */
import type {ReviewApi} from './contracts.js';

/** @aiPurpose Select an existing tab even when it is hidden behind another tab. @aiUsage New auxiliary documents reuse column two; source documents retain their original group. */
export function reviewEditorColumn(api: ReviewApi, uri: {toString(): string}, beside = false): number | undefined {
  const group = api.window.tabGroups.all.find(group => group.tabs.some(tab => tab.input instanceof api.TabInputText && tab.input.uri.toString() === uri.toString()));
  return group?.viewColumn ?? (beside ? api.ViewColumn.Two : undefined);
}
