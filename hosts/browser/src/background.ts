/** @aiPurpose Open the shared Page directly from the extension action using optional saved settings. */
import {openPagePanel, openPageFrames} from './launcher.js';
chrome.action.onClicked.addListener(() => {
  void (async () => {
    const key = 'dancingai.page-launcher.endpoint', saved = await chrome.storage.local.get(key);
    const address = typeof saved[key] === 'string' ? saved[key] : '';
    await openPagePanel(address);
    const frames = await openPageFrames(address);
    if (frames.failed) throw Error(`页面工具已打开，${frames.failed} 个 iframe 已导航或接入失败，请重试。`);
    await chrome.action.setBadgeText({text: ''});
    await chrome.action.setTitle({title: '打开 DancingAI'});
  })().catch(async error => {
    await chrome.action.setBadgeText({text: '!'});
    await chrome.action.setTitle({title: error instanceof Error ? error.message : String(error)});
  });
});
