/** @aiPurpose Reveal one existing page UI or inject the public bundled Page into the exact user-selected Document. */
import {parseServiceEndpoint} from '@dancingai/api/service';

/** @aiPurpose Open the same page toolbar on ordinary HTTP(S) pages. @aiUsage Call from the user's extension action; endpoint configures only a newly injected Page. */
export async function openPagePanel(address: string, chosenTab?: chrome.tabs.Tab, enable?: (tabId: number, documentId: string) => Promise<void>): Promise<'existing' | 'injected'> {
  const tab = chosenTab ?? (await chrome.tabs.query({active: true, lastFocusedWindow: true}))[0];
  if (tab?.id === undefined || !tab.url || !/^https?:\/\//.test(tab.url)) throw Error('请在普通 HTTP(S) 网页上打开页面面板。');
  const tabId = tab.id;
  const [probe] = await chrome.scripting.executeScript({target: {tabId, frameIds: [0]}, world: 'MAIN', func: () => {
    const host = document.querySelector<HTMLElement>('[data-dancingai-page-tools]');
    if (!host) return false;
    host.hidden = false;
    host.dispatchEvent(new Event('dancingai:reveal'));
    return true;
  }});
  if (!probe?.documentId) throw Error('当前页面已变化，请重新打开。');
  if (probe.result === true && !address.trim()) {
    await enable?.(tabId, probe.documentId);
    return 'existing';
  }
  const endpoint = address.trim() ? parseServiceEndpoint(address.trim()).url : null;
  const target = {tabId, documentIds: [probe.documentId]};
  await chrome.scripting.executeScript({target, world: 'MAIN', files: ['page.js']});
  const [result] = await chrome.scripting.executeScript({target, world: 'MAIN', args: [endpoint], func: async (endpoint: string | null) => {
    const existing = document.querySelector<HTMLElement>('[data-dancingai-page-tools]');
    const api = Reflect.get(window, 'DancingAI') as {mount(options: {endpoint?: string; service?: false; mode: 'auto'}): {ready: Promise<void>; dispose(): void}; connectService?(endpoint: string): Promise<unknown>} | undefined;
    if (!api) return {ok: false, message: '页面工具加载失败。'};
    if (existing) {
      existing.hidden = false; existing.dispatchEvent(new Event('dancingai:reveal'));
      try {
        if (endpoint) {
          if (!api.connectService) throw Error('页面接入版本过旧，请更新接入并刷新页面。');
          await api.connectService(endpoint);
        }
        return {ok: true};
      } catch (error) {return {ok: false, message: error instanceof Error ? error.message : String(error)};}
    }
    let handle: ReturnType<typeof api.mount> | undefined;
    try {
      handle = api.mount(endpoint ? {endpoint, mode: 'auto'} : {service: false, mode: 'auto'});
      await handle.ready;
      const host = document.querySelector<HTMLElement>('[data-dancingai-page-tools]');
      if (!host) throw Error('页面工具尚未就绪。');
      host.dispatchEvent(new Event('dancingai:reveal'));
      return {ok: true};
    } catch (error) {handle?.dispose(); return {ok: false, message: error instanceof Error ? error.message : String(error)};}
  }});
  const reply = result?.result as {ok?: boolean; message?: string} | undefined;
  if (!reply?.ok) throw Error(reply?.message || '当前页面已变化，请重新打开。');
  await enable?.(tabId, probe.documentId);
  return probe.result === true ? 'existing' : 'injected';
}

/** Inject only frames admitted by activeTab or explicitly granted site permissions. Never follows a replaced Document. */
export async function openPageFrames(address: string, chosenTab?: chrome.tabs.Tab): Promise<{connected: number; failed: number}> {
  const tab = chosenTab ?? (await chrome.tabs.query({active: true, lastFocusedWindow: true}))[0];
  if (tab?.id === undefined || !tab.url || !/^https?:\/\//.test(tab.url)) throw Error('请在普通 HTTP(S) 网页使用 iframe 检查。');
  const tabId = tab.id;
  const documents = await chrome.scripting.executeScript({target: {tabId, allFrames: true}, world: 'MAIN', func: () => ({origin: location.origin, api: typeof (window as unknown as {DancingAI?: {connectFrames?: unknown}}).DancingAI?.connectFrames === 'function'})});
  const allowedOrigins = [...new Set(documents.map(item => (item.result as {origin?: string})?.origin).filter((value): value is string => !!value && /^https?:\/\//.test(value)))];
  const endpoint = address.trim() ? parseServiceEndpoint(address.trim()).url : null;
  let connected = 0, failed = 0;
  for (const item of documents) {
    if (!item.documentId || !allowedOrigins.includes((item.result as {origin: string}).origin)) continue;
    const target = {tabId, documentIds: [item.documentId]};
    try {
      if (!(item.result as {api?: boolean}).api) await chrome.scripting.executeScript({target, world: 'MAIN', files: ['page.js']});
      const [reply] = await chrome.scripting.executeScript({target, world: 'MAIN', args: [endpoint, allowedOrigins], func: async (endpoint: string | null, allowedOrigins: string[]) => {
        const api = Reflect.get(window, 'DancingAI') as {mount(options: unknown): {ready: Promise<void>; dispose(): void}; connectFrames(origins: string[]): void} | undefined;
        if (!api) throw Error('iframe 页面工具未加载。');
        if (!document.querySelector('[data-dancingai-page-tools]')) {
          const handle = api.mount({...endpoint ? {endpoint} : {service: false}, frames: {allowedParentOrigins: allowedOrigins, allowedChildOrigins: allowedOrigins}});
          try {await handle.ready;} catch (error) {handle.dispose(); throw error;}
        }
        api.connectFrames(allowedOrigins); return {ok: true};
      }});
      if ((reply?.result as {ok?: boolean})?.ok) connected++; else failed++;
    } catch {failed++;}
  }
  return {connected, failed};
}
