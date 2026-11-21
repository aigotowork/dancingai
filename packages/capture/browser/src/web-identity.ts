/** @aiPurpose Reads optional public Web SDK descriptors inside an independently validated, bounded Browser document lifetime. */
import {
  decodeWebIdentitySnapshot, WEB_IDENTITY_ROOT_ATTRIBUTE, WEB_IDENTITY_NODE_ATTRIBUTE,
  type WebDescriptorPolicy, type WebIdentityReadResult, type WebNodeDescriptor,
} from '../../web-sdk/src/index.js';
import type { Selector } from '@dancingai/feedback/history-model';
import type { CaptureFacts, SourceResult } from '../../src/index.js';
import { freezeBrowserValue } from './history.js';

/** @aiPurpose Supplies finite default budgets for optional page identity. @aiUsage Override explicitly when a trusted host needs a different bounded observation budget. */
export const BROWSER_IDENTITY_POLICY: WebDescriptorPolicy = Object.freeze({ maxRootBytes: 4096, maxNodeBytes: 4096, maxCandidates: 128, maxTotalBytes: 131072 });

/** @aiPurpose Couples optional decoded hints to host-owned nodes without exporting those nodes into facts. @aiUsage Revalidate the ticket before publishing or opening; unavailable identity preserves ordinary Browser fallback. */
export type BrowserIdentityRead = {
  readonly result: WebIdentityReadResult;
  readonly entries: ReadonlyArray<{ readonly element: Element; readonly identity: WebNodeDescriptor }>;
  readonly isCurrent: () => boolean;
};

/** @aiPurpose Supplies explicit finite budgets and host validity for one descriptor sample. @aiUsage Call only for a permitted ordinary top document and pass the current session lifetime predicate. */
export type BrowserIdentityOptions = { readonly policy: WebDescriptorPolicy; readonly isCurrent: () => boolean };

/** @aiPurpose Samples root/node/root JSON with independent document and element ownership checks. @aiUsage Omit elements to enumerate only published nodes up to maxCandidates plus one truncation sentinel. */
export function readBrowserWebIdentity(doc: Document, options: BrowserIdentityOptions, elements?: ReadonlyArray<Element>): BrowserIdentityRead {
  const unavailable = (reason: Extract<WebIdentityReadResult, { status: 'unavailable' }>['reason']): BrowserIdentityRead => ({ result: { status: 'unavailable', reason, warnings: [] }, entries: [], isCurrent: () => false });
  const win = doc.defaultView, root = doc.documentElement;
  const validDocument = () => !!win && win.document === doc && win === win.top && /^https?:$/.test(win.location.protocol) && doc.documentElement === root && options.isCurrent();
  try {
    if (!validDocument()) return unavailable('context-changed');
    if (![options.policy.maxRootBytes, options.policy.maxNodeBytes, options.policy.maxCandidates, options.policy.maxTotalBytes].every(value => Number.isSafeInteger(value) && value > 0)) return unavailable('invalid-input');
    const before = root.getAttribute(WEB_IDENTITY_ROOT_ATTRIBUTE);
    if (before === null) return unavailable('missing-sdk');
    if (before.length > options.policy.maxRootBytes) return unavailable('budget-exceeded');
    const nodes: Element[] = [];
    let truncated = false;
    if (elements) {
      truncated = elements.length > options.policy.maxCandidates;
      nodes.push(...elements.slice(0, options.policy.maxCandidates));
    } else {
      const iterator = doc.createTreeWalker(root, 1);
      let node: Node | null, visited = 0;
      while ((node = iterator.nextNode())) {
        if (++visited > 10000) { truncated = true; break; }
        const element = node as Element;
        if (!element.hasAttribute(WEB_IDENTITY_NODE_ATTRIBUTE)) continue;
        if (nodes.length === options.policy.maxCandidates) { truncated = true; break; }
        nodes.push(element);
      }
    }
    const validNodes = () => nodes.every(node => node.ownerDocument === doc && node.isConnected && node.getRootNode() === doc);
    if (!validNodes()) return unavailable('context-changed');
    const texts = nodes.map(node => node.getAttribute(WEB_IDENTITY_NODE_ATTRIBUTE));
    const after = root.getAttribute(WEB_IDENTITY_ROOT_ATTRIBUTE);
    if (!validDocument() || !validNodes()) return unavailable('context-changed');
    const result = decodeWebIdentitySnapshot({ rootBefore: before, nodes: texts, rootAfter: after, truncated }, options.policy);
    return {
      result,
      entries: result.status === 'available' ? result.nodes.map((identity, index) => ({ element: nodes[index]!, identity })) : [],
      isCurrent: () => validDocument() && validNodes() && root.getAttribute(WEB_IDENTITY_ROOT_ATTRIBUTE) === before && nodes.every((node, index) => node.getAttribute(WEB_IDENTITY_NODE_ATTRIBUTE) === texts[index]),
    };
  } catch { return unavailable('context-changed'); }
}

/** @aiPurpose Converts validated page hints into the existing custom selector grammar. @aiUsage This selector is optional context, never a canonical ID or authentication proof. */
export function browserIdentitySelector(read: BrowserIdentityRead, element: Element): Selector | undefined {
  if (read.result.status !== 'available') return undefined;
  const node = read.entries.find(entry => entry.element === element)?.identity;
  if (!node) return undefined;
  return { type: 'custom', provider: 'icomment.web-identity', value: { buildId: read.result.root.buildId, stableId: node.stableId, component: node.component, instanceKey: node.instanceKey, ...(node.sourceRef ? { sourceRef: { ...node.sourceRef } } : {}) } };
}

/** @aiPurpose Adds only validated optional identity to frozen capture facts while preserving ordinary no-SDK capture. @aiUsage Read the descriptor before yielding and recheck it before calling this bounded projection. */
export function enhanceBrowserCapture(facts: CaptureFacts, read: BrowserIdentityRead, element: Element, maxBytes: number): SourceResult<CaptureFacts> {
  if (read.result.status === 'available' && !read.isCurrent()) return { ok: false, error: { code: 'context-changed', message: 'Optional SDK identity changed during capture.' } };
  const selector = browserIdentitySelector(read, element);
  const value: CaptureFacts = {
    ...facts,
    targetFact: { ...facts.targetFact, selectors: selector ? [...facts.targetFact.selectors, selector] : facts.targetFact.selectors },
    revisionFacts: facts.revisionFacts.map(fact => ({ ...fact, identity: fact.identity.kind === 'web' && read.result.status === 'available' ? { ...fact.identity, buildId: read.result.root.buildId } : fact.identity })),
    gaps: read.result.status === 'unavailable' ? [...facts.gaps, { code: 'selector-missing', severity: 'info', canContinue: true, description: `Optional Web SDK identity unavailable (${read.result.reason}); ordinary Browser facts are preserved.` }] : facts.gaps,
  };
  if (new TextEncoder().encode(JSON.stringify(value)).byteLength > maxBytes) return { ok: false, error: { code: 'invalid-input', message: 'Capture including optional descriptor context exceeds its byte budget.' } };
  return { ok: true, value: freezeBrowserValue(value) };
}
