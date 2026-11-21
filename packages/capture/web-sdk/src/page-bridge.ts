/** @aiPurpose Publishes bounded identity hints with registration-scoped DOM ownership and synchronous lifetime cleanup. */
import type { SourceResult } from '../../src/index.js';
import {
  WEB_IDENTITY_NODE_ATTRIBUTE, WEB_IDENTITY_PROTOCOL, WEB_IDENTITY_ROOT_ATTRIBUTE, WEB_IDENTITY_SCHEMA_VERSION,
  type CreateWebIdentityPublisher, type WebDescriptorPolicy, type WebElementIdentityHandle,
  type WebIdentityPublisher, type WebRootDescriptor,
} from './contracts.js';
import { decodeWebIdentitySnapshot } from './descriptor.js';

type Publication = { handle: WebElementIdentityHandle; text?: string; unsubscribe: () => void };
const owners = new WeakMap<Document, WebIdentityPublisher>();
const encoder = new TextEncoder();
const invalid = <T>(message: string): SourceResult<T> => ({ ok: false, error: { code: 'invalid-input', message } });
const changed = <T>(): SourceResult<T> => ({ ok: false, error: { code: 'context-changed', message: 'The publication or its registration is no longer current.' } });
const positive = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
const text = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

/** @aiPurpose Owns one registration's root and per-node descriptors. @aiUsage Use actual current C01 handles from the same document root; each publish replaces the bounded set, and dispose removes only still-owned attributes and subscriptions. */
export const createWebIdentityPublisher: CreateWebIdentityPublisher = (registration, policy) => {
  if (!policy || ![policy.maxRootBytes, policy.maxNodeBytes, policy.maxCandidates, policy.maxTotalBytes].every(positive)) {
    return invalid('All four publication budgets must be positive safe integers.');
  }
  if (!registration || !registration.document?.documentElement || typeof registration.isCurrent !== 'function' ||
      typeof registration.onDispose !== 'function' || !text(registration.registrationKey) || !positive(registration.generation) ||
      !text(registration.buildId) || (registration.projectKey !== undefined && !text(registration.projectKey))) {
    return invalid('A current document registration handle is required.');
  }
  if (!registration.isCurrent()) return changed();
  const document = registration.document;
  const root = document.documentElement;
  const limits: WebDescriptorPolicy = { maxRootBytes: policy.maxRootBytes, maxNodeBytes: policy.maxNodeBytes, maxCandidates: policy.maxCandidates, maxTotalBytes: policy.maxTotalBytes };
  if (owners.has(document)) return invalid('Dispose the existing publisher before creating another for this document.');
  if (root.hasAttribute(WEB_IDENTITY_ROOT_ATTRIBUTE)) return invalid('The root descriptor attribute is already owned by another publisher or the page.');

  let disposed = false;
  let publishing = false;
  let revision = 0;
  let rootText: string | undefined;
  let unsubscribeRegistration = () => {};
  const publications = new Map<Element, Publication>();
  const current = () => !disposed && owners.get(document) === publisher && registration.isCurrent() && document.documentElement === root;
  const rootOwned = () => rootText === undefined ? !root.hasAttribute(WEB_IDENTITY_ROOT_ATTRIBUTE) : root.getAttribute(WEB_IDENTITY_ROOT_ATTRIBUTE) === rootText;
  const writeRoot = (value: string) => {
    const prior = rootText;
    rootText = value;
    try { root.setAttribute(WEB_IDENTITY_ROOT_ATTRIBUTE, value); }
    catch (error) {
      if (root.getAttribute(WEB_IDENTITY_ROOT_ATTRIBUTE) === prior) rootText = prior;
      throw error;
    }
  };
  const removeNode = (element: Element, publication: Publication) => {
    publications.delete(element);
    publication.unsubscribe();
    if (publication.text !== undefined && element.getAttribute(WEB_IDENTITY_NODE_ATTRIBUTE) === publication.text) element.removeAttribute(WEB_IDENTITY_NODE_ATTRIBUTE);
  };
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    const failures: unknown[] = [];
    const release = (action: () => void) => { try { action(); } catch (error) { failures.push(error); } };
    release(unsubscribeRegistration);
    release(() => { if (rootText !== undefined && root.getAttribute(WEB_IDENTITY_ROOT_ATTRIBUTE) === rootText) root.removeAttribute(WEB_IDENTITY_ROOT_ATTRIBUTE); });
    for (const [element, publication] of publications) release(() => removeNode(element, publication));
    if (owners.get(document) === publisher) owners.delete(document);
    if (failures.length) throw new AggregateError(failures, 'Publisher cleanup failed after releasing all available owned resources.');
  };
  const expire = (): SourceResult<void> => { dispose(); return changed(); };
  const publisher: WebIdentityPublisher = Object.freeze({
    dispose,
    publish(handles: ReadonlyArray<WebElementIdentityHandle>): SourceResult<void> {
      if (!current()) return expire();
      if (publishing) return changed();
      if (!Array.isArray(handles) || handles.length > limits.maxCandidates) return invalid('The complete publication must fit maxCandidates; publication is never silently truncated.');
      if (!rootOwned()) return expire();
      if (revision === Number.MAX_SAFE_INTEGER) return invalid('The publication revision has been exhausted.');

      const next = new Map<Element, { handle: WebElementIdentityHandle; text: string }>();
      for (const handle of handles) {
        if (!handle || handle.registration !== registration || !handle.element ||
            handle.element.ownerDocument !== document || handle.element.getRootNode() !== document) {
          return invalid('Every published handle must belong to this registration and document root.');
        }
        if (!handle.isCurrent()) return publications.has(handle.element) ? expire() : changed();
        if (next.has(handle.element)) return invalid('A node may appear only once in a publication.');
        const previousNode = publications.get(handle.element);
        if (previousNode ? previousNode.handle !== handle || handle.element.getAttribute(WEB_IDENTITY_NODE_ATTRIBUTE) !== previousNode.text : handle.element.hasAttribute(WEB_IDENTITY_NODE_ATTRIBUTE)) {
          return invalid('A node descriptor attribute is already owned or has changed.');
        }
        const identity = handle.identity;
        const ref = identity.sourceRef;
        // The canonical shape has a fixed field count; cap strings before serialization allocation.
        if (![identity.registrationKey, identity.instanceKey, identity.stableId, identity.component, ...(ref ? [ref.buildId, ref.path] : [])].every(value => typeof value === 'string' && value.length <= limits.maxNodeBytes)) {
          return invalid('A node identity exceeds maxNodeBytes or has invalid string fields.');
        }
        const nodeText = JSON.stringify({
          registrationKey: identity.registrationKey, generation: identity.generation, instanceKey: identity.instanceKey,
          stableId: identity.stableId, component: identity.component,
          ...(ref === undefined ? {} : { sourceRef: { buildId: ref.buildId, path: ref.path, ...(ref.line === undefined ? {} : { line: ref.line }), ...(ref.column === undefined ? {} : { column: ref.column }) } }),
        });
        next.set(handle.element, { handle, text: nodeText });
      }
      const nextRoot: WebRootDescriptor = {
        protocol: WEB_IDENTITY_PROTOCOL, schemaVersion: WEB_IDENTITY_SCHEMA_VERSION,
        registrationKey: registration.registrationKey, generation: registration.generation,
        publicationRevision: revision + 1, state: 'ready', buildId: registration.buildId,
        ...(registration.projectKey === undefined ? {} : { projectKey: registration.projectKey }),
      };
      if ([nextRoot.registrationKey, nextRoot.buildId, nextRoot.projectKey ?? ''].some(value => value.length > limits.maxRootBytes)) return invalid('The registration exceeds maxRootBytes.');
      const ready = JSON.stringify(nextRoot);
      const updating = JSON.stringify({ ...nextRoot, state: 'updating' });
      if (encoder.encode(updating).byteLength > limits.maxRootBytes || encoder.encode(ready).byteLength > limits.maxTotalBytes / 2) return invalid('The root publication exceeds its byte budget.');
      const strings = [...next.values()].map(item => item.text);
      if (strings.length > 0) {
        const decoded = decodeWebIdentitySnapshot({ rootBefore: ready, nodes: strings, rootAfter: ready }, limits);
        if (decoded.status !== 'available' || decoded.warnings.length !== 0) return invalid('The identity snapshot is invalid or exceeds its byte budget.');
      }

      publishing = true;
      try {
        for (const [element, item] of next) {
          if (publications.has(element)) continue;
          const publication: Publication = { handle: item.handle, unsubscribe: () => {} };
          publications.set(element, publication);
          publication.unsubscribe = item.handle.onDispose(() => {
            if (disposed) return;
            if (publishing || !current()) { dispose(); return; }
            const remaining = [...publications.values()].filter(entry => entry.handle !== item.handle).map(entry => entry.handle);
            const result = publisher.publish(remaining);
            if (!result.ok) dispose();
          });
          if (!current()) { publication.unsubscribe(); return expire(); }
        }
        revision++;
        writeRoot(updating);
        if (!current() || !rootOwned()) return expire();
        for (const [element, publication] of publications) {
          if (!next.has(element)) removeNode(element, publication);
          if (!current() || !rootOwned()) return expire();
        }
        for (const [element, item] of next) {
          if (!item.handle.isCurrent()) return expire();
          const publication = publications.get(element)!;
          publication.text = item.text;
          element.setAttribute(WEB_IDENTITY_NODE_ATTRIBUTE, item.text);
          if (!current() || !rootOwned() || element.getAttribute(WEB_IDENTITY_NODE_ATTRIBUTE) !== item.text) return expire();
        }
        // Custom-element reactions may invalidate an earlier node while a later node is written.
        const nodesCurrent = () => [...next.values()].every(item => item.handle.isCurrent() && item.handle.element.getAttribute(WEB_IDENTITY_NODE_ATTRIBUTE) === item.text);
        if (!nodesCurrent()) return expire();
        writeRoot(ready);
        if (!current() || !rootOwned() || !nodesCurrent()) return expire();
        return { ok: true, value: undefined };
      } catch {
        dispose();
        return { ok: false, error: { code: 'unavailable', message: 'DOM publication failed; owned publication was released.' } };
      } finally {
        publishing = false;
      }
    },
  });
  owners.set(document, publisher);
  unsubscribeRegistration = registration.onDispose(dispose);
  if (!current()) { unsubscribeRegistration(); dispose(); return changed(); }
  return { ok: true, value: publisher };
};
