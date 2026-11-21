/** @aiPurpose Compose the explicit current-native profile without page-selected filesystem authority. */
import {createBrowserFileHostPort} from '@dancingai/feedback-native';
import type {NativeFileSession, NativeFileProfile} from '@dancingai/feedback-native';
import {nativeRuntime} from './native-runtime.js';
import {configuration} from '../profiles/native/configuration.js';
const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const input = (id: string) => element<HTMLInputElement>(id).value;
const host = createBrowserFileHostPort({...configuration, runtime: nativeRuntime()});
let profiles: ReadonlyArray<NativeFileProfile> = [], session: NativeFileSession | undefined, busy = false;
const recoveryPrefix = 'harness.native-current.original-attempt';
let recovery: Array<{key: string; value: unknown}> = [];
let download: {bytes: Uint8Array; name: string; mediaType: string} | undefined;
function refreshRecovery() {
  recovery = Object.keys(localStorage).filter(key => key.startsWith(recoveryPrefix)).map(key => {
    try {return {key, value: JSON.parse(localStorage.getItem(key) ?? 'null') as unknown};}
    catch {return {key, value: {message: '原恢复记录无法解析，请保留并人工核对'}};}
  });
}
refreshRecovery();
const mutationIds = ['save', 'reply', 'import', 'attach'];
function update() {
  for (const id of [...mutationIds, 'list', 'read', 'responses', 'resource-read', 'close']) element<HTMLButtonElement>(id).disabled = busy || !session || recovery.length > 0 && mutationIds.includes(id);
  element<HTMLButtonElement>('connect').disabled = busy || !!session;
  element<HTMLButtonElement>('discover').disabled = busy || !!session;
  element<HTMLSelectElement>('profiles').disabled = busy || !!session;
  element<HTMLButtonElement>('checked').hidden = recovery.length === 0;
  element<HTMLButtonElement>('checked').disabled = busy || !session;
  element<HTMLButtonElement>('download').disabled = !download;
}
function show(value: unknown, message: string) {element('result').textContent = JSON.stringify(value, (_key, v) => v instanceof Uint8Array ? {byteLength: v.length} : v, 2); element('status').textContent = message;}
function perform(id: string, action: () => Promise<void>) {
  element(id).addEventListener('click', () => {if (busy) return; busy = true; update(); void action().catch(error => show(String(error), '操作未完成；保留原输入。')).finally(() => {busy = false; update();});});
}
async function call<M extends Parameters<NativeFileSession['call']>[0]>(method: M, args: unknown[], intent?: unknown) {
  if (!session) throw new Error('请先连接');
  const target = {profileId: session.profileId, target: session.target};
  const recoveryKey = `${recoveryPrefix}.${crypto.randomUUID()}`;
  if (intent) {
    refreshRecovery();
    if (recovery.length) throw new Error('原尝试尚待核对；请勿覆盖或重放');
    localStorage.setItem(recoveryKey, JSON.stringify({target, method, intent, state: 'pending'}));
    refreshRecovery();
  }
  const result = await (session.call as (...args: unknown[]) => Promise<any>)(method, ...args);
  const domain = result.ok ? result.value : undefined;
  const unknown = !result.ok && result.error.effect === 'unknown' || domain?.ok === false && ['unknown', 'partial'].includes(domain.effect);
  if (intent) {
    if (unknown) localStorage.setItem(recoveryKey, JSON.stringify({target, method, intent, result}));
    else localStorage.removeItem(recoveryKey);
    refreshRecovery();
  }
  show(result, unknown ? '原结果未知或部分完成；写入已暂停，请读取原对象核对。' : result.ok ? domain?.ok === false ? '领域操作未完成；查看原结果。' : '已收到本机结果。' : result.error.message);
  return domain;
}
void perform('discover', async () => {const result = await host.listProfiles(); if (!result.ok) {show(result, result.error.message); return;} profiles = result.value; const select = element<HTMLSelectElement>('profiles'); select.replaceChildren(...profiles.map(profile => {const option = document.createElement('option'); option.value = profile.id; option.textContent = `${profile.label} · ${profile.target.workspaceRoot}`; return option;})); show(result, '请选择原保存位置后连接。');});
void perform('connect', async () => {
  const profile = profiles.find(profile => profile.id === input('profiles')); if (!profile) throw new Error('请先读取本机配置');
  const result = await host.acquire(profile); if (!result.ok) {show(result, result.error.message); return;}
  session = result.value; element('connection').textContent = session.target.workspaceRoot;
  session.invalidated.addEventListener('abort', () => {session = undefined; download = undefined; element('connection').textContent = '连接已结束；原尝试保留'; update();}, {once: true});
  show(profile, '已连接原保存位置。');
});
void perform('close', async () => {const original = session; session = undefined; show(await original?.close(), '连接已关闭。'); element('connection').textContent = '连接已关闭';});
void perform('save', async () => {
  const request = {directory: input('directory'), draft: {metadata: {schema: 'feedback-annotation', target: {kind: input('kind'), ref: input('target')}, status: 'open'}, content: input('content')}};
  const result = await call('createAnnotation', [request], request); if (result?.ok) {element<HTMLInputElement>('address').value = result.value.address; element('record').textContent = request.draft.content; element('status').textContent = '意见已保存到原目录。';}
});
void perform('reply', async () => {const request = {to: input('address'), content: input('reply-content')}; await call('createReply', [request], request);});
void perform('list', async () => {await call('listDirectory', [{directory: input('directory'), limit: 50}]);});
void perform('read', async () => {const result = await call('read', [input('address')]); element('record').textContent = result?.items?.map((item: any) => item.record?.content ?? item.reason ?? '').join('\n') ?? '';});
void perform('responses', async () => {await call('responses', [input('address'), {limit: 50}]);});
void perform('import', async () => {
  const file = element<HTMLInputElement>('file').files?.[0]; if (!file) throw new Error('请先选择材料');
  if (file.size > configuration.limits.maxBinaryBytes) throw new Error('材料超过本机字节预算');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(byte => byte.toString(16).padStart(2, '0')).join('');
  const request = {directory: input('directory'), name: file.name, mediaType: file.type || 'application/octet-stream', bytes};
  const result = await call('importResource', [request], {directory: request.directory, name: file.name, byteLength: bytes.length, digest: `sha256:${digest}`});
  if (result?.ok) element<HTMLInputElement>('resource').value = result.value.address;
});
void perform('attach', async () => {const args = [input('address'), input('resource')]; await call('attachResource', args, {owner: args[0], resource: args[1]});});
void perform('resource-read', async () => {
  download = undefined;
  const result = await call('readResource', [input('resource'), {owner: input('address')}]);
  if (result?.ok && result.value.state === 'bytes') {
    download = {bytes: result.value.bytes, name: result.value.resource.record.metadata.name ?? 'material.bin', mediaType: result.value.resource.record.metadata.mediaType ?? 'application/octet-stream'};
    element('resource-result').textContent = `${result.value.byteLength} bytes · ${result.value.digest}`;
  } else element('resource-result').textContent = '材料不可读或为外部引用';
});
element('download').addEventListener('click', () => {
  if (!download) return;
  const url = URL.createObjectURL(new Blob([new Uint8Array(download.bytes)], {type: download.mediaType}));
  const link = document.createElement('a'); link.href = url; link.download = download.name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
element('checked').addEventListener('click', () => {
  if (busy || !session) return;
  // Clear only the displayed attempts for this exact root; never clear another tab's new or different-root intent.
  for (const item of recovery) {
    const value = item.value as {target?: {profileId?: string; target?: {workspaceRoot?: string}}};
    if (value?.target?.profileId === session.profileId && value.target.target?.workspaceRoot === session.target.workspaceRoot) localStorage.removeItem(item.key);
  }
  refreshRecovery(); show(recovery, '已确认所选原目标的核对；其他目标的原尝试继续保留。'); update();
});
window.addEventListener('storage', () => {refreshRecovery(); update();});
window.addEventListener('pagehide', () => {void session?.close();});
if (recovery.length) show(recovery, '存在原未决尝试；写入已暂停，请连接原目标读取核对。'); update();
