/** @aiPurpose Starts explicit top-frame review and validates native screenshot requests. */
import type { ScreenshotHost } from '@icomment/sources/browser';
import { installBrowserScreenshotBroker } from '@icomment/sources/browser/chrome';
declare const chrome: {
  action: {
    onClicked: { addListener(listener: (tab: { id?: number; url?: string }) => void): void; removeListener(listener: (tab: { id?: number; url?: string }) => void): void };
    setBadgeText(details: { tabId: number; text: string }): Promise<void>;
    setTitle(details: { tabId: number; title: string }): Promise<void>;
  };
  scripting: { executeScript(details: { target: { tabId: number; frameIds?: number[]; documentIds?: string[] }; files?: string[]; func?: () => unknown }): Promise<Array<{ documentId: string; result: unknown }>> };
  runtime: { id: string; onMessage: { addListener(listener: (message: unknown, sender: { id?: string; frameId?: number; documentId?: string; url?: string; tab?: { id?: number; windowId: number } }, respond: (result: Awaited<ReturnType<ScreenshotHost['capture']>>) => void) => boolean | undefined): void } };
  tabs: {
    query(query: { active: boolean; windowId: number }): Promise<Array<{ id: number; url?: string }>>;
    captureVisibleTab(windowId: number, options: { format: 'png' }): Promise<string>;
    getZoom(tabId: number): Promise<number>;
    onActivated: { addListener(listener: (info: { windowId: number }) => void): void };
    onUpdated: { addListener(listener: (tabId: number, info: { status?: string; url?: string }) => void): void };
    onRemoved: { addListener(listener: (tabId: number) => void): void };
  };
};

const localReviewAction = async (tab: { id?: number; url?: string }) => {
  if (tab.id === undefined) return;
  try {
    if (!tab.url || !/^https?:\/\//.test(tab.url)) throw new Error('仅支持已授权的普通 HTTP(S) 页面');
    await chrome.scripting.executeScript({ target: { tabId: tab.id, frameIds: [0] }, files: ['extension/content-script.js'] });
    await chrome.action.setBadgeText({ tabId: tab.id, text: '' });
  } catch {
    await chrome.action.setBadgeText({ tabId: tab.id, text: '!' });
    await chrome.action.setTitle({ tabId: tab.id, title: '无法访问此页面：请在允许的 HTTP(S) 页面重新启动审阅' });
  }
};

let installed = false;
/** @aiPurpose Installs the existing local review and native screenshot handlers once. @aiUsage The standalone background and trusted Product worker reuse the same accepted host behavior. */
export function installBrowserLocalExtension(options: { readonly localReview?: boolean } = {}): void {
if (installed) { if (options.localReview === false) chrome.action.onClicked.removeListener(localReviewAction); return; }
installed = true;
if (options.localReview !== false) chrome.action.onClicked.addListener(localReviewAction);

installBrowserScreenshotBroker();

}

if (typeof chrome !== 'undefined' && chrome.action?.onClicked) installBrowserLocalExtension();
