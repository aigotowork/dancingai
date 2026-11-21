/** Observer roots are instrumentation; an inspected subject's Composer remains business content. */
export const screenshotObserverRoots = '[data-dancingai-review-control-host],[data-dai-react-page-control-host],[data-dancingai-page-tools],[data-dancingai-overlay-root],[data-dancingai-screenshot-sandbox],[data-dancingai-component-overview],[data-dancingai-extension-overlay],[data-dancingai-issue-markers]';

export const screenshotSubjectRoot = '[data-inspection-page-subject]';

/** Record readable style boundaries without adding attributes to the observed page.
 * The renderer preserves custom-element roots but flattens ordinary div roots;
 * their style tags must not become document-wide rules in its private clone. */
export function snapshotScreenshotShadows(document: Document): (cloned: Document) => void {
  type Boundary = {selector: string; sheets: string[]; children: Boundary[]};
  const excluded = `script,[data-html2canvas-ignore],${screenshotObserverRoots}`;
  // html2canvas replaces custom tags with divs before onclone. Count their
  // emitted tag too so an adjacent ordinary div still resolves to its own clone.
  const tag = (element: Element) => element.localName.includes('-') ? 'div' : element.localName;
  function selector(element: Element): string {
    const siblings = [...element.parentNode!.children].filter(sibling => !sibling.matches(excluded) && tag(sibling) === tag(element));
    const own = `${tag(element)}:nth-of-type(${siblings.indexOf(element) + 1})`;
    return element.parentElement ? `${selector(element.parentElement)} > ${own}` : own;
  }
  function collect(root: Document | ShadowRoot): Boundary[] {
    return [...root.querySelectorAll('*')].filter(element => element.shadowRoot && !element.closest(excluded)).map(element => {
      const shadow = element.shadowRoot!;
      const sheets = (shadow.adoptedStyleSheets ?? []).map(sheet => [...sheet.cssRules].map(rule => rule.cssText).join('\n'));
      return {selector: selector(element), sheets, children: collect(shadow)};
    });
  }
  const boundaries = collect(document);
  function restore(root: Document | ShadowRoot, entries: Boundary[]) {
    for (const entry of entries) {
      const host = root.querySelector<HTMLElement>(entry.selector);
      if (!host) throw new Error('Screenshot shadow boundary changed during cloning');
      let shadow = host.shadowRoot;
      if (!shadow) {shadow = host.attachShadow({mode: 'open'}); shadow.append(...host.childNodes);}
      for (const css of entry.sheets) {const style = host.ownerDocument.createElement('style'); style.textContent = css; shadow.append(style);}
      restore(shadow, entry.children);
    }
  }
  return cloned => restore(cloned, boundaries);
}

/** Read only the clone, including its restored subject root; never alter live input values. */
export function paintScreenshotPlaceholders(root: Document | ShadowRoot): void {
  const view = root.ownerDocument?.defaultView ?? (root as Document).defaultView;
  if (!view) return;
  for (const textarea of root.querySelectorAll<HTMLTextAreaElement>('textarea[placeholder]')) {
    if (textarea.value) continue;
    const placeholder = view.getComputedStyle(textarea, '::placeholder');
    textarea.value = textarea.placeholder;
    textarea.style.color = placeholder.color;
  }
  for (const host of root.querySelectorAll('*')) {
    if (host.shadowRoot) paintScreenshotPlaceholders(host.shadowRoot);
  }
}
