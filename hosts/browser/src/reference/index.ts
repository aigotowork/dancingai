/** @aiPurpose Show inert previews and carry the user's decision inside the extension origin. */
import {
  referenceChannel, referenceFiles, referenceSelectionLimit, validateLocalReference, type LocalReference,
} from '@dancingai/inspection-page/local-reference/contract';
import {deleteLocalReference, listLocalReferences} from './store.js';

const token = location.hash.slice(1);
const destination = document.querySelector<HTMLParagraphElement>('#destination')!;
const status = document.querySelector<HTMLParagraphElement>('#status')!;
const list = document.querySelector<HTMLUListElement>('#references')!;
const confirm = document.querySelector<HTMLButtonElement>('#confirm')!;
const cancel = document.querySelector<HTMLButtonElement>('#cancel')!;
const selection = new Set<string>();
let candidate: LocalReference | undefined, busy = false, complete = false;

function report(error: unknown) {
  status.textContent = error instanceof Error ? error.message : '本机参考库不可用，请重载扩展后重试。';
}
function refreshConfirm() {
  confirm.disabled = busy || complete || (!candidate && !selection.size);
}
async function send(action: string, ids?: string[]) {
  const reply = await chrome.runtime.sendMessage({channel: referenceChannel, token, action, ids});
  if (reply?.state === 'error' || !reply) throw Error(reply?.message ?? '此请求已结束，请返回原网页重试。');
  return reply;
}
function download(name: string, href: string) {
  const link = document.createElement('a');
  link.textContent = name.endsWith('.json') ? '下载元素 JSON' : '下载截图';
  link.href = href;
  link.download = name;
  return link;
}
function render(item: LocalReference, picking: boolean, saved: boolean) {
  const {capture, id} = item, files = referenceFiles(item);
  const card = document.createElement('li'), article = document.createElement('article');
  const picture = document.createElement('img'), detail = document.createElement('div');
  const title = document.createElement('strong'), page = document.createElement('small'), time = document.createElement('small');
  const text = document.createElement('p');
  const label = document.createElement('label');
  const source = capture.page.title || new URL(capture.page.url).hostname;
  const element = (capture.element.text || capture.element.id || capture.element.tag).slice(0, 160);
  title.textContent = element;
  page.textContent = source + ' · ' + capture.page.url;
  time.textContent = new Date(capture.capturedAt).toLocaleString();
  text.textContent = '<' + capture.element.tag + (capture.element.id ? ' #' + capture.element.id : '') + '>';
  picture.alt = '截图 · ' + element;
  picture.src = 'data:' + files.image.mediaType + ';base64,' + files.image.base64;
  if (picking) {
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.addEventListener('change', () => {
      if (!checkbox.checked) selection.delete(id);
      else if (selection.size < referenceSelectionLimit) selection.add(id);
      else {checkbox.checked = false; status.textContent = '每次最多选择 8 条素材。';}
      refreshConfirm();
    });
    label.append(checkbox, title);
  } else label.append(title);
  detail.append(label, text, page, time);
  const tools = document.createElement('div');
  tools.className = 'tools';
  tools.append(download(files.metadata.name, 'data:application/json;charset=utf-8,' + encodeURIComponent(files.metadata.text)), download(files.image.name, picture.src));
  if (saved && !picking) {
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '删除';
    remove.setAttribute('aria-label', '删除 ' + element);
    remove.addEventListener('click', async event => {
      if (!event.isTrusted || !window.confirm('删除这条本机参考？已加入草稿的原件会保留。')) return;
      try {
        await deleteLocalReference(id);
        card.remove();
        status.textContent = list.children.length ? '已删除本机参考。' : '暂无本机参考。';
      } catch (error) {report(error);}
    });
    tools.append(remove);
  }
  detail.append(tools);
  article.append(picture, detail);
  card.append(article);
  list.append(card);
}

async function start() {
  if (token) {
    const reply = await send('preview');
    if (reply.reference) candidate = validateLocalReference(reply.reference);
    destination.textContent = candidate ? '保存到此浏览器' : '添加到此网页 · ' + reply.page;
    confirm.textContent = candidate ? '确认保存本机参考' : '添加所选参考';
    confirm.hidden = cancel.hidden = false;
  }
  if (candidate) {
    render(candidate, false, false);
    status.textContent = '';
  } else {
    const {items, unreadable} = await listLocalReferences();
    items.forEach(item => render(item, !!token, true));
    status.textContent = unreadable.length ? '部分本机参考无法读取，原件仍保留。'
      : items.length ? (token ? '选择要交给当前网页的参考原件。' : '') : '暂无本机参考。';
    if (unreadable.length && !token) {
      try {
        const href = 'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(unreadable, null, 2));
        const recovery = download('local-reference-recovery.json', href);
        recovery.textContent = '下载无法读取的原件';
        status.after(recovery);
      } catch {status.textContent += ' 此格式无法导出为 JSON。';}
    }
  }
  refreshConfirm();
}
confirm.addEventListener('click', async event => {
  if (!event.isTrusted || confirm.disabled || !token) return;
  busy = true;
  refreshConfirm();
  try {
    const reply = await send('confirm', [...selection]);
    if (reply.state !== 'complete') throw Error('插件未确认操作结果。');
    complete = true;
    window.close();
  } catch (error) {report(error);}
  finally {busy = false; refreshConfirm();}
});
cancel.addEventListener('click', async event => {
  if (!event.isTrusted || !token || busy) return;
  try {await send('cancel');} catch {window.close();}
});
void start().catch(report);
