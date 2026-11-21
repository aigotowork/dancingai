/** @aiPurpose Owns document-local identity lifetimes without publishing DOM data or retaining disposed bindings. */
import type { SourceResult } from '../../src/index.js';
import type { RegisterWebIdentity, WebElementIdentityHandle, WebElementIdentityInput, WebNodeDescriptor, WebRegistrationHandle, WebSourceRef } from './index.js';

type DocumentSlot = { generation: number; registration?: WebRegistrationHandle };
const documents = new WeakMap<Document, DocumentSlot>();

const invalid = <T>(message: string): SourceResult<T> => ({ ok: false, error: { code: 'invalid-input', message } });
const expired = <T>(): SourceResult<T> => ({ ok: false, error: { code: 'context-changed', message: 'This identity lifetime is no longer current; dispose it before registering or identifying again.' } });
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

function sourceRef(input: unknown, buildId: string): WebSourceRef | undefined {
  if (!isRecord(input) || input.buildId !== buildId || !isText(input.path)) return undefined;
  const path = input.path;
  if (/[\\:\u0000-\u001f\u007f?#]/u.test(path) || path.startsWith('/') || path.split('/').some(part => !part || part === '.' || part === '..')) return undefined;
  if ([input.line, input.column].some(value => value !== undefined && (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1))) return undefined;
  return Object.freeze({ buildId, path, ...(input.line === undefined ? {} : { line: input.line as number }), ...(input.column === undefined ? {} : { column: input.column as number }) });
}

function sameIdentity(left: WebElementIdentityInput, right: WebElementIdentityInput): boolean {
  return left.stableId === right.stableId && left.component === right.component &&
    left.sourceRef?.buildId === right.sourceRef?.buildId && left.sourceRef?.path === right.sourceRef?.path &&
    left.sourceRef?.line === right.sourceRef?.line && left.sourceRef?.column === right.sourceRef?.column;
}

function lifetime() {
  let disposed = false;
  const listeners = new Set<() => void>();
  return {
    get disposed() { return disposed; },
    onDispose(listener: () => void): () => void {
      if (disposed) { listener(); return () => {}; }
      const subscription = () => listener();
      listeners.add(subscription);
      return () => { listeners.delete(subscription); };
    },
    // Mark and detach listeners before running user code, so reentrant disposal is harmless.
    finish(): Array<() => void> {
      if (disposed) return [];
      disposed = true;
      const pending = [...listeners];
      listeners.clear();
      return pending;
    }
  };
}

function notify(callbacks: ReadonlyArray<() => void>): void {
  const errors: unknown[] = [];
  for (const callback of callbacks) {
    try { callback(); } catch (error) { errors.push(error); }
  }
  if (errors.length) throw new AggregateError(errors, 'Identity disposal callbacks failed after owned bindings were released.');
}

/** @aiPurpose Registers one document and its mounted element identities. @aiUsage Repeated matching calls share a lifetime; dispose before changing inputs or reusing a stale node. */
export const register: RegisterWebIdentity = (document, input) => {
  if (!document || document.nodeType !== 9 || !document.documentElement) return invalid('A document with a document element is required.');
  if (!isRecord(input) || !isText(input.buildId) || (input.projectKey !== undefined && !isText(input.projectKey))) return invalid('buildId and an optional projectKey must be nonempty strings.');
  const { buildId, projectKey } = input;
  const slot = documents.get(document) ?? { generation: 0 };
  const existing = slot.registration;
  if (existing) {
    if (!existing.isCurrent()) return expired();
    return existing.buildId === buildId && existing.projectKey === projectKey ? { ok: true, value: existing } : invalid('Dispose the existing registration before changing buildId or projectKey.');
  }
  if (slot.generation === Number.MAX_SAFE_INTEGER) return invalid('The document generation has been exhausted.');
  const root = document.documentElement;
  const view = document.defaultView;
  const state = lifetime();
  const children = new Map<Element, WebElementIdentityHandle>();
  const registrationKey = Array.from(globalThis.crypto.getRandomValues(new Uint32Array(4)), part => part.toString(16).padStart(8, '0')).join('');
  const generation = slot.generation + 1;
  let nextInstance = 0;
  let stale = false;

  const registration: WebRegistrationHandle = Object.freeze({
    document, registrationKey, generation, buildId, ...(projectKey === undefined ? {} : { projectKey }),
    isCurrent(): boolean {
      if (state.disposed || stale || slot.registration !== registration) return false;
      try { stale = document.documentElement !== root || document.defaultView !== view || (view !== null && view.document !== document); }
      catch { stale = true; }
      return !stale;
    },
    onDispose: state.onDispose,
    identifyElement(element: Element, identityInput: WebElementIdentityInput): SourceResult<WebElementIdentityHandle> {
      if (!registration.isCurrent()) return expired();
      const previous = children.get(element);
      if (!element || element.nodeType !== 1 || element.ownerDocument !== document || !element.isConnected) {
        previous?.isCurrent();
        return invalid('The element must be connected to this registration document.');
      }
      if (!isRecord(identityInput) || !isText(identityInput.stableId) || !isText(identityInput.component)) return invalid('stableId and component must be nonempty strings.');
      const ref = identityInput.sourceRef === undefined ? undefined : sourceRef(identityInput.sourceRef, buildId);
      if (identityInput.sourceRef !== undefined && ref === undefined) return invalid('sourceRef must match the build and contain a repository-relative path with positive safe-integer positions.');
      const identity = { stableId: identityInput.stableId, component: identityInput.component, ...(ref === undefined ? {} : { sourceRef: ref }) };
      if (previous) {
        if (!previous.isCurrent()) return expired();
        return sameIdentity(previous.identity, identity) ? { ok: true, value: previous } : invalid('Dispose the existing element identity before changing its inputs.');
      }
      if (nextInstance === Number.MAX_SAFE_INTEGER) return invalid('The registration instance keys have been exhausted.');
      const descriptor: WebNodeDescriptor = Object.freeze({ ...identity, registrationKey, generation, instanceKey: `${registrationKey}:${++nextInstance}` });
      const childState = lifetime();
      let childStale = false;
      const child: WebElementIdentityHandle = Object.freeze({
        element, registration, identity: descriptor,
        isCurrent(): boolean {
          if (childState.disposed || childStale || !registration.isCurrent() || children.get(element) !== child) return false;
          childStale = element.ownerDocument !== document || !element.isConnected;
          return !childStale;
        },
        onDispose: childState.onDispose,
        dispose(): void {
          const callbacks = childState.finish();
          if (children.get(element) === child) children.delete(element);
          notify(callbacks);
        }
      });
      children.set(element, child);
      return { ok: true, value: child };
    },
    dispose(): void {
      const callbacks = state.finish();
      if (slot.registration === registration) delete slot.registration;
      const owned = [...children.values()];
      children.clear();
      notify([...owned.map(child => () => child.dispose()), ...callbacks]);
    }
  });
  slot.generation = generation;
  slot.registration = registration;
  documents.set(document, slot);
  if (!registration.isCurrent()) { registration.dispose(); return expired(); }
  return { ok: true, value: registration };
};
