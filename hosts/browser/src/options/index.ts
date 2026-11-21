/** @aiPurpose Edit the native launcher endpoint with explicit persisted, draft and pending states. */
import {parseServiceEndpoint} from '@dancingai/api/service';

const setting = 'dancingai.page-launcher.endpoint';
const form = document.querySelector<HTMLFormElement>('form')!, endpoint = document.querySelector<HTMLInputElement>('#endpoint')!;
const button = document.querySelector<HTMLButtonElement>('button[type=submit]')!, status = document.querySelector<HTMLElement>('#status')!, mode = document.querySelector<HTMLElement>('#mode')!;
let savedAddress = '', busy = true;

function report(message: string, tone: 'neutral' | 'success' | 'error' = 'neutral') {
  status.textContent = message; status.dataset.tone = tone;
}
function render() {
  endpoint.disabled = busy;
  button.disabled = busy || endpoint.value.trim() === savedAddress;
  button.textContent = busy ? '保存中…' : '保存设置';
  form.setAttribute('aria-busy', String(busy));
  mode.textContent = savedAddress ? '已配置服务' : '无服务模式';
  mode.dataset.service = String(Boolean(savedAddress));
}
endpoint.addEventListener('input', () => {
  endpoint.removeAttribute('aria-invalid');
  report(endpoint.value.trim() === savedAddress ? '设置已保存' : '有未保存的更改');
  render();
});
form.addEventListener('submit', event => {
  event.preventDefault();
  if (button.disabled) return;
  const value = endpoint.value.trim();
  let address: string;
  try {address = value ? parseServiceEndpoint(value).url : '';}
  catch (error) {endpoint.setAttribute('aria-invalid', 'true'); report(error instanceof Error ? error.message : String(error), 'error'); endpoint.focus(); return;}
  busy = true; render(); report('正在保存…');
  void chrome.storage.local.set({[setting]: address}).then(() => {
    savedAddress = address; endpoint.value = address;
    report(address ? '已保存服务地址' : '已保存 · 无服务模式', 'success');
  }).catch(() => {report('保存失败，请重试。输入的地址已保留。', 'error');}).finally(() => {busy = false; render();});
});

if (typeof chrome !== 'undefined' && chrome.runtime?.id) {
  document.querySelector('#version')!.textContent = `v${chrome.runtime.getManifest().version}`;
  void chrome.storage.local.get(setting).then(saved => {
    savedAddress = typeof saved[setting] === 'string' ? saved[setting] : '';
    endpoint.value = savedAddress; busy = false; render(); report('设置已保存');
  }).catch(() => {mode.textContent = '读取失败'; report('无法读取设置，请重新加载此页面。', 'error');});
} else {
  mode.textContent = '外观预览'; button.textContent = '保存设置';
  report('请在扩展的设置页中修改服务地址。');
}
