/** @aiPurpose Compose a discoverable development-only page host with exact Node-provided Client admission. */
export function createLocalPageHostLines(entry: string): string[] {
  return [`
let __dancingaiToolsNode;
let __dancingaiToolsButton;
let __dancingaiToolsMessage;
let __dancingaiPageMount;
let __dancingaiPageConnection;
let __dancingaiPageSession;
let __dancingaiPageOpening = false;
let __dancingaiPageRequested = isClientReviewPageHostActivation(__dancingaiReviewPageHostSearch);
let __dancingaiPageOpenSearch = __dancingaiReviewPageHostSearch;
const __dancingaiRenderTools = () => {
  if (__dancingaiEntryDisposed || !document.body) return;
  if (!__dancingaiToolsNode) {
    __dancingaiToolsNode = document.createElement('aside');
    __dancingaiToolsNode.setAttribute('data-dancingai-page-tools', '');
    __dancingaiToolsNode.setAttribute('aria-label', 'DancingAI 页面工具');
    __dancingaiToolsNode.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483002;font:13px/1.5 system-ui;max-width:280px';
    __dancingaiToolsButton = document.createElement('button');
    __dancingaiToolsButton.type = 'button';
    __dancingaiToolsButton.setAttribute('aria-label', '打开页面工具');
    __dancingaiToolsButton.setAttribute('aria-expanded', 'false');
    __dancingaiToolsButton.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H4l-3 3V11.5a8.5 8.5 0 0 1 8.5-8.5h3a8.5 8.5 0 0 1 8.5 8.5Z"/><path d="M7 9h8M7 13h5"/></svg>';
    __dancingaiToolsButton.style.cssText = 'display:grid;place-items:center;width:48px;height:48px;margin-left:auto;color:#334155;background:#f8fafc;border:1px solid #cbd5e1;border-radius:50%;box-shadow:0 3px 16px #0f172a26;cursor:pointer';
    __dancingaiToolsButton.onfocus = () => { __dancingaiToolsButton.style.outline = '3px solid #2563eb'; __dancingaiToolsButton.style.outlineOffset = '3px'; };
    __dancingaiToolsButton.onblur = () => { __dancingaiToolsButton.style.outline = ''; };
    __dancingaiToolsButton.onclick = () => { __dancingaiPageOpenSearch = '?dancingai=true'; __dancingaiPageRequested = true; void __dancingaiOpenLocalPageHost(); };
    __dancingaiToolsMessage = document.createElement('output');
    __dancingaiToolsMessage.setAttribute('aria-live', 'polite');
    __dancingaiToolsMessage.style.cssText = 'display:block;font-size:12px;background:#f8fafc;color:#334155;border-radius:8px';
    __dancingaiToolsNode.append(__dancingaiToolsButton, __dancingaiToolsMessage);
    document.body.append(__dancingaiToolsNode);
  }
  const mounted = !!__dancingaiReviewPageHostLease;
  if (__dancingaiToolsNode.hidden !== mounted) __dancingaiToolsNode.hidden = mounted;
  if (__dancingaiStatusNode && __dancingaiStatusNode.hidden !== mounted) __dancingaiStatusNode.hidden = mounted;
  const available = !!__dancingaiPageConnection?.inspectionClientUrl;
  const disabled = !available || __dancingaiPageOpening;
  if (__dancingaiToolsButton.disabled !== disabled) __dancingaiToolsButton.disabled = disabled;
  const title = __dancingaiPageOpening ? '正在打开页面工具…' : available ? '打开页面工具 · 反馈、检查与操作' : '页面工具等待本地服务连接';
  if (__dancingaiToolsButton.title !== title) __dancingaiToolsButton.title = title;
};
const __dancingaiOpenLocalPageHost = async () => {
  if (!__dancingaiPageRequested || __dancingaiPageOpening || !__dancingaiPageConnection?.inspectionClientUrl || __dancingaiEntryDisposed) return;
  if (__dancingaiReviewPageHostLease) { __dancingaiPageMount?.open?.(); return; }
  const connection = __dancingaiPageConnection;
  const session = __dancingaiPageSession;
  const generation = __dancingaiPageHostGeneration;
  __dancingaiPageOpening = true; __dancingaiRenderTools();
  try {
    const module = await import(${JSON.stringify(entry)});
    if (__dancingaiEntryDisposed || generation !== __dancingaiPageHostGeneration || session !== __dancingaiPageSession || connection.inspectionClientUrl !== __dancingaiPageConnection?.inspectionClientUrl) return;
    if (typeof module.default !== 'function') throw new TypeError('Invalid page host mount');
    __dancingaiReviewPageHostLease = __dancingaiInstallation.openReviewPageHost({
      search: __dancingaiPageOpenSearch,
      mount: bridge => {
        __dancingaiPageMount = module.default(bridge, {
        inspectionClientUrl: connection.inspectionClientUrl,
        serverUrl: connection.runtimeUrl,
        reconnectOnDisconnect: true,
        closeHost: () => { __dancingaiClosePageHost(); __dancingaiPageMount = undefined; __dancingaiPageRequested = false; __dancingaiRenderTools(); __dancingaiToolsButton?.focus(); },
        });
        return __dancingaiPageMount;
      },
    });
    __dancingaiToolsMessage.textContent = '';
  } catch {
    if (generation === __dancingaiPageHostGeneration) __dancingaiToolsMessage.textContent = '页面工具加载失败，请检查开发依赖后重新打开。';
  } finally {
    if (generation === __dancingaiPageHostGeneration) { __dancingaiPageOpening = false; __dancingaiRenderTools(); }
  }
};
// UI-only request: no project/session/Document authority or task command is accepted.
const __dancingaiRequestPageOpen = async event => {
  const detail = event.detail;
  if (!detail || Object.keys(detail).length !== 1 || typeof detail.requestId !== 'string' || !detail.requestId || detail.requestId.length > 128) return;
  const generation = __dancingaiPageHostGeneration;
  __dancingaiPageOpenSearch = '?dancingai=true';
  __dancingaiPageRequested = true;
  await __dancingaiOpenLocalPageHost();
  __dancingaiPageRequested = false;
  const opened = !__dancingaiEntryDisposed && generation === __dancingaiPageHostGeneration && !!__dancingaiReviewPageHostLease;
  if (opened) __dancingaiPageMount?.open?.();
  document.dispatchEvent(new CustomEvent('harness:page-tools:opened', {detail: {requestId: detail.requestId, status: opened ? 'opened' : 'unavailable'}}));
};
__dancingaiUpdatePageHost = status => {
  const ready = status.state === 'connected' && status.components.status === 'ready';
  const next = ready ? status.project : undefined;
  const session = ready ? status.session.id : undefined;
  if (__dancingaiPageSession !== session || __dancingaiPageConnection?.inspectionClientUrl !== next?.inspectionClientUrl) {
    if (!__dancingaiReviewPageHostLease) __dancingaiPageOpening = false;
  }
  __dancingaiPageConnection = next; __dancingaiPageSession = session;
  __dancingaiRenderTools();
  if (!__dancingaiReviewPageHostLease) void __dancingaiOpenLocalPageHost();
};
document.addEventListener('DOMContentLoaded', __dancingaiRenderTools);
document.addEventListener('harness:page-tools:open', __dancingaiRequestPageOpen);
__dancingaiRenderTools();
if (__dancingaiStatusValue) __dancingaiUpdatePageHost(__dancingaiStatusValue);
const __dancingaiDisposePageTools = () => {
  __dancingaiUpdatePageHost = undefined;
  document.removeEventListener('DOMContentLoaded', __dancingaiRenderTools);
  document.removeEventListener('harness:page-tools:open', __dancingaiRequestPageOpen);
  __dancingaiToolsNode?.remove();
};
import.meta.hot?.accept(${JSON.stringify(entry)}, () => { __dancingaiClosePageHost(); __dancingaiPageMount = undefined; __dancingaiPageOpening = false; __dancingaiRenderTools(); });
`];
}
