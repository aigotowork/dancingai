/** @aiPurpose Share identical style text while preserving independently composed feature styles and lifetimes. */
export interface ReactStyleLease {
  dispose(): void;
}
interface StyleEntry {
  readonly element: HTMLStyleElement;
  references: number;
}
const styles = new WeakMap<Document | ShadowRoot, Map<string, StyleEntry>>();

/** @aiPurpose Install a document-scoped style contribution. @aiUsage Each lease releases only its exact CSS text; identical contributions share an element. */
export function installDocumentStyles(document: Document, textContent: string, id?: string): ReactStyleLease {
  return install(document, textContent, id);
}
/** @aiPurpose Install styles inside an existing shadow surface. @aiUsage Dispose the returned lease with the owning feature; sibling contributions remain installed. */
export function installShadowStyles(shadowRoot: ShadowRoot, textContent: string): ReactStyleLease {
  return install(shadowRoot, textContent);
}
function install(target: Document | ShadowRoot, textContent: string, id?: string): ReactStyleLease {
  let entries = styles.get(target);
  if (!entries) { entries = new Map(); styles.set(target, entries); }
  let entry = entries.get(textContent);
  if (!entry) {
    const document = target.nodeType === 9 ? target as Document : target.ownerDocument!;
    const element = document.createElement("style");
    if (id !== undefined) element.id = id;
    element.textContent = textContent;
    (target.nodeType === 9 ? document.head : target).append(element);
    entry = { element, references: 0 };
    entries.set(textContent, entry);
  }
  entry.references += 1;
  const owned = entry;
  let disposed = false;
  return { dispose() {
    if (disposed) return;
    disposed = true;
    owned.references -= 1;
    if (owned.references !== 0) return;
    owned.element.remove();
    entries.delete(textContent);
    if (entries.size === 0) styles.delete(target);
  } };
}
