import {browserActionDocument} from './browser-document.js';
/** Copy from the click handler, including HTTP Documents and nested ShadowRoots. */
export function copyText(document: Document, value: string, origin?: HTMLElement): Promise<void> {
  const clipboard = browserActionDocument(document).defaultView?.navigator.clipboard;
  if (clipboard?.writeText) return clipboard.writeText(value).catch(() => legacyCopy(document, value, origin));
  // Run synchronously before yielding the originating user gesture on HTTP.
  try {legacyCopy(document, value, origin); return Promise.resolve();} catch (error) {return Promise.reject(error);}
}
function legacyCopy(document: Document, value: string, origin?: HTMLElement): void {
  let active = (origin?.getRootNode() as Document | ShadowRoot | undefined)?.activeElement as HTMLElement | null ?? document.activeElement as HTMLElement | null;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement as HTMLElement;
  const input = active && 'selectionStart' in active ? active as HTMLTextAreaElement : undefined;
  const start = input?.selectionStart, end = input?.selectionEnd, direction = input?.selectionDirection;
  const scope = active?.getRootNode() as (ShadowRoot & {getSelection?(): Selection | null}) | undefined;
  const selection = scope?.getSelection?.() ?? document.getSelection();
  const ranges = selection ? Array.from({length: selection.rangeCount}, (_, i) => selection.getRangeAt(i).cloneRange()) : [];
  const field = document.createElement('textarea');
  field.value = value; field.setAttribute('aria-label', '复制内容');
  field.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none';
  const root = active?.getRootNode();
  // A modal makes the surrounding body inert; keep the copy field in its active dialog.
  const parent = active?.closest('dialog[open]') ?? (root?.nodeType === 11 ? root : document.body);
  parent.appendChild(field);
  try {field.focus({preventScroll: true}); field.select(); if (!document.execCommand('copy')) throw Error('复制失败，请重试。');}
  finally {
    field.remove(); active?.focus({preventScroll: true});
    if (input && start != null && end != null) input.setSelectionRange(start, end, direction ?? undefined);
    else if (selection) {selection.removeAllRanges(); for (const range of ranges) selection.addRange(range);}
  }
}
