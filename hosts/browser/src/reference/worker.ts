/** @aiPurpose Admit only native action-scoped intent and independently confirmed extension actions. */
import {
  isReferenceId, referenceChannel, referencePageUrl, referenceSelectionLimit, referenceSessionMs,
  validateReferenceCapture, type LocalReference,
} from '@dancingai/inspection-page/local-reference/contract';
import {addLocalReference, listLocalReferences} from './store.js';

const reviewPath = 'reference/index.html';
const grants = new Map<number, {documentId: string; url: string}>();
interface Session {
  tabId: number;
  documentId: string;
  url: string;
  requestId: string;
  token: string;
  reviewTab: Promise<number>;
  timer: ReturnType<typeof setTimeout>;
  reference?: LocalReference;
  confirming: boolean;
}
const sessions = new Map<string, Session>();

export async function enableLocalReferences(tabId: number, documentId: string) {
  const target = {tabId, documentIds: [documentId]};
  const [reply] = await chrome.scripting.executeScript({target, world: 'ISOLATED', func: () => location.href});
  if (reply?.documentId !== documentId || typeof reply.result !== 'string') throw Error('原网页已变化。');
  referencePageUrl(reply.result);
  await chrome.scripting.executeScript({target, world: 'ISOLATED', files: ['reference/relay.js']});
  revoke(tabId);
  grants.set(tabId, {documentId, url: reply.result});
  await chrome.tabs.sendMessage(tabId, {channel: referenceChannel, state: 'reset'}, {documentId});
}

async function observe({tabId, documentId, url}: Pick<Session, 'tabId' | 'documentId' | 'url'>) {
  const [reply] = await chrome.scripting.executeScript({
    target: {tabId, documentIds: [documentId]}, world: 'ISOLATED', func: () => location.href,
  });
  if (reply?.documentId !== documentId || reply.result !== url || grants.get(tabId)?.documentId !== documentId) {
    throw Error('原网页已变化，请回到原页重试。');
  }
}

async function relay(session: Session, result: object) {
  await chrome.tabs.sendMessage(session.tabId, {channel: referenceChannel, requestId: session.requestId, ...result}, {documentId: session.documentId});
}

function release(session: Session) {
  clearTimeout(session.timer);
  sessions.delete(session.token);
}
function cancel(session: Session) {
  release(session);
  void relay(session, {state: 'cancelled'}).catch(() => {});
  void session.reviewTab.then(tabId => chrome.tabs.remove(tabId)).catch(() => {});
}
function revoke(tabId: number) {
  grants.delete(tabId);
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

async function pageIntent(message: Record<string, unknown>, sender: chrome.runtime.MessageSender) {
  const {requestId, mode, action} = message;
  const tabId = sender.tab?.id, documentId = sender.documentId;
  if (sender.frameId !== 0 || tabId === undefined || !documentId ||
      typeof requestId !== 'string' || !/^[0-9a-f]{32}$/.test(requestId)) return;
  const grant = grants.get(tabId);
  if (!grant || grant.documentId !== documentId) return;
  const prior = [...sessions.values()].find(session => session.tabId === tabId);
  if (action === 'cancel') {if (prior?.requestId === requestId) cancel(prior); return;}
  if (action !== 'open' || (mode !== 'save' && mode !== 'import') || prior) return;
  await observe({tabId, ...grant});
  // The await above can interleave with a second request or a native revocation.
  if (grants.get(tabId) !== grant || [...sessions.values()].some(session => session.tabId === tabId)) return;
  let reference;
  if (mode === 'save') {
    const capture = validateReferenceCapture(message.candidate);
    if (capture.page.url !== referencePageUrl(grant.url)) throw Error('参考素材来自之前的页面，请重新截图。');
    reference = {id: crypto.randomUUID(), capture};
  }
  const token = crypto.randomUUID();
  const reviewTab = chrome.tabs.create({url: chrome.runtime.getURL(reviewPath) + '#' + token, active: true}).then(tab => {
    if (tab.id === undefined) throw Error('插件无法打开参考窗口。');
    return tab.id;
  });
  const timer = setTimeout(() => {const session = sessions.get(token); if (session) cancel(session);}, referenceSessionMs);
  const session: Session = {tabId, ...grant, requestId, token, reviewTab, timer, ...(reference ? {reference} : {}), confirming: false};
  sessions.set(token, session);
  try {await reviewTab; return {state: 'review'};}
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
      await relay(session, {state: 'complete'}).catch(() => {});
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
      await relay(session, {state: 'complete', items});
    }
    release(session);
    return {state: 'complete'};
  } finally {session.confirming = false;}
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || message?.channel !== referenceChannel) return;
  const hostPage = sender.url?.startsWith(chrome.runtime.getURL(reviewPath) + '#');
  const run = hostPage ? review(message, sender) : pageIntent(message, sender);
  void run.then(reply => respond(reply ?? {state: 'error'}), error => {
    respond({state: 'error', message: error instanceof Error ? error.message : '本机参考库不可用，原件保留。'});
  });
  return true;
});
