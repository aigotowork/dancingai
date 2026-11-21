/** @aiPurpose Share one outer Workspace target without moving live DOM or feedback ownership. */
import {useSyncExternalStore} from 'react';
import {pageSessionId} from '../feedback-session/identity.js';
export interface FrameDescription {id: string; path: string[]; label: string; url: string; title: string; runtime: boolean; reason?: string;}
export interface FrameTarget extends FrameDescription {
  isCurrent(): boolean;
  call<T = unknown>(action: string, input?: unknown): Promise<T>;
  invoke<T = unknown>(method: string, input?: unknown): Promise<T>;
}
interface State {targets: readonly FrameDescription[]; target: FrameTarget | null; selectedId?: string; selectedKind?:string; selection?: {kind: string; id: string; open?: boolean}; revision: number;}
const stores = new WeakMap<Document, ReturnType<typeof createStore>>();
function createStore() {
  let state: State = {targets: [], target: null, revision: 0};
  const listeners = new Set<() => void>();
  return {read: () => state, subscribe(listener: () => void) {listeners.add(listener);return () => {listeners.delete(listener);};},
    update(patch: Partial<State>) {state = {...state, ...patch, revision: state.revision+1};for(const listener of listeners)listener();}};
}
export function frameTargetStore(document: Document) {let value=stores.get(document);if(!value){value=createStore();stores.set(document,value);}return value;}
export function useFrameTarget(document: Document) {const store=frameTargetStore(document);return useSyncExternalStore(store.subscribe,store.read);}
export const frameDocumentId = pageSessionId;
