import {computeAccessibleDescription, computeAccessibleName, getRole, isInaccessible} from 'dom-accessibility-api';
import {ELEMENT_ACCESSIBILITY_ATTRIBUTES, validElementAccessibilityAttribute} from '@dancingai/inspection-contracts/context';
import type {ElementAccessibility, ElementSummary} from '@dancingai/inspection-contracts/context';

const excluded = 'script,style,noscript,template';
const privateText = 'input,textarea,select,[contenteditable]:not([contenteditable="false"])';
const nativeAttributes = ['id', 'for', 'type', 'alt', 'title', 'href', 'multiple', 'size', 'hidden', 'disabled', 'inert', 'tabindex', 'contenteditable', 'scope'] as const;
const references = ['aria-labelledby', 'aria-describedby', 'aria-owns'] as const;
const ariaAttributes = ELEMENT_ACCESSIBILITY_ATTRIBUTES.filter(key => key === 'role' || key.startsWith('aria-'));
const compact = (text: string, size: number) => text.replace(/\s+/g, ' ').trim().slice(0, size);

/** A single inert, bounded projection per observation. No live control values or cloneNode. */
export function projectAccessibility(selected: Element, gaps: Set<string>, isTool: (element: Element) => boolean, options: {maxNodes?: number; priority?: Element} = {}) {
  const originalDocument = selected.ownerDocument, win = originalDocument.defaultView!;
  const doc = originalDocument.implementation.createHTMLDocument('');
  doc.replaceChildren();
  // The library requires a Window even with injected styles. Only this detached document changes.
  Object.defineProperty(doc, 'defaultView', {value: win});
  const clones = new Map<Element, Element>(), originals = new Map<Element, Element>();
  const expanded = new Set<Element>(), inspected = new Set<Node>();
  const styles = new Map<Element, CSSStyleDeclaration>(), summaries = new Map<Element, ElementSummary>();
  const pending: Element[] = [];
  const maxNodes = options.maxNodes ?? 1000;
  let visits = 0, textLeft = 16000, referenceCount = 0, truncated = false;
  const gap = (reason: string) => gaps.add(`DOM accessibility: ${reason}`);
  gap('computed from bounded DOM facts, not the native browser accessibility tree; CSS generated content and control/editor values are omitted.');

  function visit(node: Node): boolean {
    if (inspected.has(node)) return true;
    if (visits === maxNodes) {truncated = true; gap(`projection truncated at ${maxNodes} visited nodes.`); return false;}
    inspected.add(node); visits++; return true;
  }
  function lineage(element: Element): Element[] | undefined {
    const chain: Element[] = [];
    for (let node: Element | null = element; node; node = node.parentElement) {
      if (chain.length === 32) {truncated = true; gap('ancestor proof unavailable beyond 32 levels; affected facts omitted.'); return;}
      if (node.ownerDocument !== originalDocument || node.getRootNode() !== originalDocument || isTool(node) || node.matches(excluded)) {
        gap('tool UI, executable content and embedded documents are excluded from semantic references.'); return;
      }
      chain.push(node);
    }
    return chain;
  }
  function attribute(element: Element, key: string): string | null {
    const value = element.getAttribute(key);
    if (value !== null && value.length > 512) gap('attribute values truncated at 512 characters.');
    return value?.slice(0, 512) ?? null;
  }
  function ensure(element: Element): Element | undefined {
    const existing = clones.get(element);
    if (existing) return existing;
    const chain = lineage(element);
    if (!chain) return;
    for (const original of chain.reverse()) {
      if (clones.has(original)) continue;
      if (!visit(original)) return;
      const clone = doc.createElementNS(original.namespaceURI, original.localName);
      for (const key of [...nativeAttributes, ...ariaAttributes]) {
        let value = attribute(original, key);
        if (value === null) continue;
        if ((references as readonly string[]).includes(key)) {
          const ids = value.trim().split(/\s+/).filter(Boolean);
          if (ids.length > 8) gap('ID references truncated at 8 per attribute.');
          value = ids.slice(0, 8).join(' ');
        }
        // Preserve link semantics without copying or loading a page URL.
        clone.setAttribute(key, key === 'href' ? '#' : value);
      }
      clones.set(original, clone); originals.set(clone, original); pending.push(original);
      const parent = original.parentElement ? clones.get(original.parentElement) : doc;
      const last = parent!.lastElementChild, lastOriginal = last && originals.get(last);
      // References can discover an earlier sibling after the selected branch. Keep native label order.
      const before = lastOriginal && original.compareDocumentPosition(lastOriginal) & 4
        ? Array.from(parent!.children).find(sibling => original.compareDocumentPosition(originals.get(sibling)!) & 4) ?? null
        : null;
      parent!.insertBefore(clone, before);
    }
    return clones.get(element);
  }
  function expand(element: Element, depth = 0): void {
    if (expanded.has(element)) return;
    const clone = ensure(element);
    if (!clone) return;
    expanded.add(element);
    if (element.matches('iframe,frame,object,embed')) {gap('embedded document interiors omitted.'); return;}
    const chain = lineage(element)!;
    if (chain.some(node => node.matches(privateText))) return;
    if (depth === 32) {if (element.firstChild) {truncated = true; gap('subtree truncated at depth 32.');} return;}
    for (let node = element.firstChild; node; node = node.nextSibling) {
      if (!visit(node)) break;
      if (node.nodeType === 1) {
        expand(node as Element, depth + 1);
        const child = clones.get(node as Element);
        // An ancestor shell may already contain the selection; restore mixed text/element order.
        if (child?.parentNode === clone) clone.appendChild(child);
      }
      else if (node.nodeType === 3) {
        const text = node.nodeValue ?? '';
        if (text.length > textLeft) gap('projection text truncated at 16000 characters.');
        if (textLeft) clone.appendChild(doc.createTextNode(text.slice(0, textLeft)));
        textLeft = Math.max(0, textLeft - text.length);
      }
    }
  }
  if (options.priority) expand(options.priority);
  expand(selected);
  // Include only bounded explicit references/native labels, never a document-wide text scan.
  for (let i = 0; i < pending.length; i++) {
    const original = pending[i]!, clone = clones.get(original)!;
    const targets: Element[] = [];
    for (const key of references) {
      for (const id of (clone.getAttribute(key) ?? '').split(/\s+/).filter(Boolean)) {
        if (referenceCount === 64) {gap('reference traversal truncated at 64 targets.'); break;}
        referenceCount++;
        const target = originalDocument.getElementById(id);
        if (target) targets.push(target);
      }
    }
    const labels = (original as HTMLInputElement).labels;
    if (labels) {
      if (labels.length > 8) gap('native labels truncated at 8.');
      for (let j = 0; j < Math.min(labels.length, 8); j++) {
        if (referenceCount === 64) {gap('reference traversal truncated at 64 targets.'); break;}
        referenceCount++; targets.push(labels[j]!);
      }
    }
    for (const target of targets) expand(target);
  }
  const getComputedStyle: typeof window.getComputedStyle = clone => {
    let style = styles.get(clone);
    if (!style) {
      const original = originals.get(clone)!;
      style = win.getComputedStyle(original); styles.set(clone, style);
    }
    return style;
  };
  const algorithmOptions = {getComputedStyle, computedStyleSupportsPseudoElements: false};
  function hidden(clone: Element): boolean {
    return isInaccessible(clone, {getComputedStyle}) || clone.closest('[inert]') !== null;
  }
  function summary(element: Element): ElementSummary {
    const cached = summaries.get(element);
    if (cached) return cached;
    const clone = clones.get(element);
    if (!clone) {gap('element outside the permitted projection; semantic facts omitted.'); return {tag: element.localName};}
    const computedRole = getRole(clone) ?? '';
    if (computedRole.length > 256) gap('roles truncated at 256 characters.');
    const role = compact(computedRole, 256);
    let name = hidden(clone) ? '' : computeAccessibleName(clone, algorithmOptions);
    // Submit/reset fallback names depend on a deliberately omitted value attribute.
    if (clone.localName === 'input' && ['submit', 'reset'].includes(clone.getAttribute('type') ?? '') && !clone.hasAttribute('aria-label') && !clone.hasAttribute('aria-labelledby')) name = '';
    if (name.length > 256) gap('accessible names truncated at 256 characters.');
    name = compact(name, 256);
    const result = {tag: element.localName, ...(role ? {role} : {}), ...(name ? {name} : {})};
    summaries.set(element, result); return result;
  }
  function accessibility(element: Element): ElementAccessibility | undefined {
    const clone = clones.get(element);
    if (!clone) return;
    let description = computeAccessibleDescription(clone, algorithmOptions);
    if (description.length > 512) gap('accessible descriptions truncated at 512 characters.');
    description = compact(description, 512);
    const attributes: Record<string, string> = {};
    for (const key of ELEMENT_ACCESSIBILITY_ATTRIBUTES) {
      let value = key === 'href' ? element.getAttribute(key) : attribute(element, key);
      if (key === 'href' && value !== null) {
        if (!value.trim() || value.trim().startsWith('#')) continue;
        if (value.length > 2048) {gap('oversized semantic href omitted.'); continue;}
        try {
          const url = new URL(value, originalDocument.baseURI);
          if (!['http:', 'https:'].includes(url.protocol)) {gap('unsupported semantic href omitted.'); continue;}
          if (url.username || url.password || url.search || url.hash) gap('semantic href credentials, query and fragment omitted.');
          url.username = ''; url.password = ''; url.search = ''; url.hash = '';
          value = url.href;
        } catch {gap('invalid semantic href omitted.'); continue;}
      }
      if (value !== null) {
        if (!validElementAccessibilityAttribute(key, value)) {gap(`unsupported semantic ${key} omitted.`); continue;}
        if (Object.keys(attributes).length === 32) {gap('supplied attributes truncated at 32 entries.'); break;}
        attributes[key] = value;
      }
    }
    const isHidden = hidden(clone);
    const disabled = element.matches(':disabled');
    const editable = element instanceof win.HTMLElement && element.isContentEditable;
    const native = element.matches('a[href],area[href],button,input:not([type="hidden"]),select,textarea,iframe,summary,audio[controls],video[controls]');
    const tabindex = element.getAttribute('tabindex');
    const focusable = !isHidden && !disabled && (native || editable || tabindex !== null && /^[+-]?\d+$/.test(tabindex.trim()));
    return {...(description ? {description} : {}), attributes, hidden: isHidden, focusable};
  }
  const contents = new Map<Element, string>();
  function content(element: Element, omitted?: ReadonlySet<Element>): string {
    const clone = clones.get(element);
    if (!clone) return '';
    const cached = omitted ? undefined : contents.get(clone);
    if (cached !== undefined) return cached;
    let text = '';
    for (const child of Array.from(clone.childNodes)) {
      const original = child.nodeType === 1 ? originals.get(child as Element) : undefined;
      text += ' ' + (child.nodeType === 3 ? child.nodeValue ?? '' : original && !omitted?.has(original) ? content(original, omitted) : '');
      if (text.length > 512) break;
    }
    text = compact(text, 256);
    if (!omitted) contents.set(clone, text);
    return text;
  }
  function ownContent(element: Element): string {
    const clone = clones.get(element);
    return clone ? compact(Array.from(clone.childNodes).filter(node => node.nodeType === 3).map(node => node.nodeValue ?? '').join(' '), 256) : '';
  }
  return {summary, accessibility, content, ownContent, elements: [...clones.keys()], truncated};
}
