/** @aiPurpose Admit only native action-scoped intent and independently confirmed extension actions. */
import {
  isReferenceId, referenceChannel, referencePageUrl, referenceSelectionLimit, referenceSessionMs,
  validateReferenceCapture, type LocalReference,
} from '@dancingai/inspection-page/local-reference/contract';
import {addLocalReference, listLocalReferences} from './store.js';

const reviewPath = 'reference/index.html';
interface Session {
  tabId: number;
  documentId: string;
  url: string;
  port: chrome.runtime.Port;
  token: string;
  reviewTab: Promise<number>;
  timer: ReturnType<typeof setTimeout>;
  reference?: LocalReference;
  confirming: boolean;
}
const sessions = new Map<string, Session>();

export async function enableLocalReferences(tabId: number, documentId: string) {
  await chrome.scripting.executeScript({
    target: {tabId, documentIds: [documentId]}, world: 'ISOLATED', files: ['reference/relay.js'],
  });
}

async function currentUrl(tabId: number, documentId: string) {
  const [reply] = await chrome.scripting.executeScript({
    target: {tabId, documentIds: [documentId]}, world: 'ISOLATED', func: () => location.href,
  });
  if (reply?.documentId !== documentId || typeof reply.result !== 'string') throw Error('原网页已变化，请回到原页重试。');
  return reply.result;
}

async function observe({tabId, documentId, url}: Session) {
  if (await currentUrl(tabId, documentId) !== url) throw Error('原网页已变化，请回到原页重试。');
}

function relay(session: Session, result: object) {
  session.port.postMessage(result);
}

function release(session: Session) {
  clearTimeout(session.timer);
  sessions.delete(session.token);
}
function cancel(session: Session) {
  release(session);
  try {relay(session, {state: 'cancelled'});} catch { /* Origin closed. */ }
  void session.reviewTab.then(tabId => chrome.tabs.remove(tabId)).catch(() => {});
}
function revoke(tabId: number) {
  for (const session of sessions.values()) if (session.tabId === tabId) cancel(session);
}

chrome.tabs.onUpdated.addListener((tabId, change) => {
  // Same-document URL changes also make the previous Page intent stale.
  if (change.status === 'loading' || change.url) revoke(tabId);
});
chrome.tabs.onRemoved.addListener(tabId => {
  revoke(tabId);
  for (const session of sessions.values()) {
    void session.reviewTab.then(reviewTab => {if (reviewTab === tabId && sessions.has(session.token)) cancel(session);}).catch(() => {});
  }
});

async function pageIntent(message: Record<string, unknown>, port: chrome.runtime.Port, connected: () => boolean) {
  const {mode} = message;
  const sender = port.sender, tabId = sender?.tab?.id, documentId = sender?.documentId;
  if (!sender || sender.id !== chrome.runtime.id || sender.frameId !== 0 || sender.documentLifecycle !== 'active' ||
      tabId === undefined || !documentId || (mode !== 'save' && mode !== 'import')) throw Error('请在当前网页重新打开本机参考。');
  // The isolated relay is installed only by a native action on this Document.
  // It survives worker idle and same-document navigation; the chooser still
  // binds to one exact URL, port and Document for its entire lifetime.
  const url = await currentUrl(tabId, documentId);
  if (!connected()) return;
  // Chrome can report the original Document URL in Port.sender after hash
  // navigation. The isolated relay samples the URL at the actual click.
  if (url !== message.url) throw Error('原网页已变化，请回到原页重试。');
  if ([...sessions.values()].some(session => session.tabId === tabId)) throw Error('请先关闭原本机参考选择窗口。');
  let reference;
  if (mode === 'save') {
    const capture = validateReferenceCapture(message.candidate);
    if (capture.page.url !== referencePageUrl(url)) throw Error('参考素材来自之前的页面，请重新截图。');
    reference = {id: crypto.randomUUID(), capture};
  }
  const token = crypto.randomUUID();
  const reviewTab = chrome.tabs.create({url: chrome.runtime.getURL(reviewPath) + '#' + token, active: true}).then(tab => {
    if (tab.id === undefined) throw Error('插件无法打开参考窗口。');
    return tab.id;
  });
  const timer = setTimeout(() => {const session = sessions.get(token); if (session) cancel(session);}, referenceSessionMs);
  const session: Session = {tabId, documentId, url, port, token, reviewTab, timer, ...(reference ? {reference} : {}), confirming: false};
  sessions.set(token, session);
  try {await reviewTab; if (sessions.get(token) === session) relay(session, {state: 'review'});}
  catch (error) {release(session); throw error;}
}

async function review(message: Record<string, unknown>, sender: chrome.runtime.MessageSender) {
  const {token, action} = message;
  if (!isReferenceId(token) || sender.url !== chrome.runtime.getURL(reviewPath) + '#' + token || sender.frameId !== 0) return;
  const session = sessions.get(token);
  if (!session || sender.tab?.id !== await session.reviewTab || sessions.get(token) !== session) {
    throw Error('此请求已结束，请返回原网页重试。');
  }
  if (action === 'cancel') {if (!session.confirming) cancel(session); return;}
  if (action === 'preview') {
    return {state: 'review', page: referencePageUrl(session.url), reference: session.reference};
  }
  if (action !== 'confirm' || session.confirming) return;
  session.confirming = true;
  try {
    await observe(session);
    if (sessions.get(token) !== session) throw Error('此请求已结束。');
    if (session.reference) {
      await addLocalReference(session.reference);
      try {relay(session, {state: 'complete'});} catch { /* Original was saved. */ }
    } else {
      const ids: unknown = message.ids;
      if (!Array.isArray(ids) || !ids.length || ids.length > referenceSelectionLimit ||
        !ids.every(isReferenceId) || new Set(ids).size !== ids.length) throw Error('请选择有效的本机参考。');
      const {items: originals} = await listLocalReferences();
      const library = new Map(originals.map(item => [item.id, item]));
      const items = ids.map(id => library.get(id));
      if (items.some(item => !item)) throw Error('所选素材已删除，请重新选择。');
      await observe(session);
      if (sessions.get(token) !== session) throw Error('此请求已结束。');
      relay(session, {state: 'complete', items});
    }
    release(session);
    return {state: 'complete'};
  } finally {session.confirming = false;}
}

chrome.runtime.onConnect.addListener(port => {
  if (port.name !== referenceChannel || !port.sender?.tab || port.sender.id !== chrome.runtime.id) return;
  let connected = true, started = false;
  port.onDisconnect.addListener(() => {
    connected = false;
    for (const session of sessions.values()) if (session.port === port) cancel(session);
  });
  port.onMessage.addListener(message => {
    if (started) return;
    started = true;
    void pageIntent(message, port, () => connected).catch(error => {
      if (connected) port.postMessage({state: 'error', message: messageFor(error)});
    });
  });
});

function messageFor(error: unknown) {
  return error instanceof Error ? error.message : '本机参考库不可用，原件保留。';
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || message?.channel !== referenceChannel ||
      !sender.url?.startsWith(chrome.runtime.getURL(reviewPath) + '#')) return;
  void review(message, sender).then(reply => respond(reply ?? {state: 'error'}), error => {
    respond({state: 'error', message: messageFor(error)});
  });
  return true;
});
