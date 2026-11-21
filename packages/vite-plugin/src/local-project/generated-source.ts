/** @aiPurpose Generate safe browser discovery and a quiet actual connection indicator. */
import { LOCAL_PROJECT_PATH } from "./registration.js";
import type { LocalProjectIdentity } from "@dancingai/inspection/client";

/** @aiPurpose Keep filesystem registration in Node and reconnection in Client.
 * @aiUsage Include only in development; remove the optional indicator on entry disposal. */
export function localProjectSource(showStatus: boolean, identity: LocalProjectIdentity): string {
  return `
let __dancingaiUpdatePageHost;
let __dancingaiStatusNode;
let __dancingaiStatusValue;
let __dancingaiStatusDisposed = false;
const __dancingaiRenderStatus = () => {
  if (${!showStatus} || __dancingaiStatusDisposed || !document.body || !__dancingaiStatusValue) return;
  if (!__dancingaiStatusNode) {
    __dancingaiStatusNode = document.createElement('output');
    __dancingaiStatusNode.setAttribute('data-dancingai-project-status', '');
    __dancingaiStatusNode.style.cssText = 'position:fixed;bottom:8px;right:8px;z-index:2147483646;font:12px/1.5 system-ui;padding:6px 10px;border-radius:6px;background:#152131;color:#edf4ff;opacity:.95;pointer-events:none;max-width:min(420px,calc(100vw - 32px));white-space:normal;overflow-wrap:anywhere';
    document.body.append(__dancingaiStatusNode);
  }
  const status = __dancingaiStatusValue;
  const text = status.state === 'connected'
    ? status.project.appName + ' · 已连接' + (status.components.status === 'ready' ? '' : ' · 组件未就绪')
    : status.diagnostic ? 'Inspection · ' + status.diagnostic.message + '。' + status.diagnostic.nextStep
    : status.state === 'connecting' ? 'Inspection · 连接中' : 'Inspection · 未连接';
  const title = status.diagnostic ? status.diagnostic.message + '。' + status.diagnostic.nextStep : status.message || '';
  const code = status.diagnostic?.code || '';
  if (__dancingaiStatusNode.dataset.code !== code) __dancingaiStatusNode.dataset.code = code;
  if (__dancingaiStatusNode.dataset.state !== status.state) __dancingaiStatusNode.dataset.state = status.state;
  if (__dancingaiStatusNode.textContent !== text) __dancingaiStatusNode.textContent = text;
  if (__dancingaiStatusNode.title !== title) __dancingaiStatusNode.title = title;
};
document.addEventListener('DOMContentLoaded', __dancingaiRenderStatus);
const __dancingaiLocalProject = {
  projectId: ${JSON.stringify(identity.projectId)},
  appName: ${JSON.stringify(identity.appName)},
  async connect(signal) {
    const response = await fetch(${JSON.stringify(LOCAL_PROJECT_PATH)}, { signal, cache: 'no-store', credentials: 'same-origin' });
    let value;
    try { value = await response.json(); } catch { throw new LocalProjectConnectionError('invalid-response'); }
    if (!response.ok) throw new LocalProjectConnectionError(value?.error?.code);
    return value;
  },
  onStatus(status) { __dancingaiStatusValue = status; __dancingaiRenderStatus(); __dancingaiUpdatePageHost?.(status); }
};
const __dancingaiDisposeProjectStatus = () => {
  __dancingaiStatusDisposed = true;
  document.removeEventListener('DOMContentLoaded', __dancingaiRenderStatus);
  __dancingaiStatusNode?.remove();
};`;
}
