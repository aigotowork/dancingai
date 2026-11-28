/** @aiPurpose Open the shared Page and grant the reference relay on explicit browser actions. */
import {openPagePanel, openPageFrames} from './launcher.js';
import {enableLocalReferences} from './reference/worker.js';

const referenceMenu = 'dancingai-enable-local-references';
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({id: referenceMenu, title: '在此页启用本机参考', contexts: ['action']});
});

async function open(tab: chrome.tabs.Tab, referencesOnly: boolean) {
  try {
    const key = 'dancingai.page-launcher.endpoint';
    const saved = referencesOnly ? {} : await chrome.storage.local.get(key);
    const address = typeof saved[key] === 'string' ? saved[key] : '';
    await openPagePanel(address, tab, enableLocalReferences);
    if (!referencesOnly) {
      const frames = await openPageFrames(address, tab);
      if (frames.failed) throw Error(`页面工具已打开，${frames.failed} 个 iframe 已导航或接入失败，请重试。`);
    }
    await chrome.action.setBadgeText({text: ''});
    await chrome.action.setTitle({title: '打开 DancingAI'});
  } catch (error) {
    await chrome.action.setBadgeText({text: '!'});
    await chrome.action.setTitle({title: error instanceof Error ? error.message : String(error)});
  }
}
chrome.action.onClicked.addListener(tab => {void open(tab, false);});
chrome.contextMenus.onClicked.addListener((info, tab) => {if (info.menuItemId === referenceMenu && tab) void open(tab, true);});
