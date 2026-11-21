/** @aiPurpose Deduplicate page addresses while preserving iframe identity in AI prompts. */
import {promptRecord} from './prompt-values.js';
type Page = {url: string; frame?: unknown};
function framePath(page: Page) {
  const frame = promptRecord(page.frame) ? page.frame : undefined;
  const path = Array.isArray(frame?.path) ? frame.path.slice(1).filter(promptRecord).map(item => promptRecord(item.frameElement) ? item.frameElement : {}) : [];
  return {path, complete: frame?.complete !== false};
}
const key = (page: Page) => JSON.stringify([page.url, framePath(page)]);
/** A page URL appears once; repeated URLs in different frames retain distinct identities. */
export function promptPages(materialPages: readonly (Page | undefined)[], fallback?: Page) {
  const pages = [...new Map(materialPages.filter((page): page is Page => !!page).map(page => [key(page), page])).values()];
  if (!pages.length && fallback) pages.push(fallback);
  return {
    heading: pages.map((page, index) => {
      const {path, complete} = framePath(page);
      const frame = path.map(item => String(item.title || item.name || item.id || `iframe ${Number(item.index ?? 0) + 1}`)).join(' > ');
      return `页面${pages.length > 1 ? index + 1 : ''}：${page.url}${frame ? `（iframe${complete ? '' : '，部分路径'}：${frame}）` : complete ? '' : '（iframe，路径未完整采集）'}`;
    }).join('\n'),
    suffix(page?: Page) {const index = page ? pages.findIndex(item => key(item) === key(page)) : -1;return pages.length > 1 && index >= 0 ? ` · 页面${index + 1}` : '';},
  };
}
