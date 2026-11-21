/** @aiPurpose Resolve borrowed object sources against their original Document, provider, scene and generation. */
import {canvasScenes, type CanvasScene} from '@dancingai/inspection/browser';
import type {HtmlInspectionProvider} from '@icomment/sources/browser/context';
import type {PageV2Scope} from '../../v2/contracts.js';
import type {PageCapabilityClient} from '../contract.js';
import type {PromptResourceInput} from '../../feedback-ui/context-composer/contracts.js';
import type {ObjectSourceRef, ObjectSource} from './contract.js';

export interface ObjectPorts {
  document: Document;
  documentId: string;
  localScopeId: string;
  assertCurrent(): void;
  html(): HtmlInspectionProvider;
  runtime(): PageV2Scope | null | undefined;
  localEnabled(): boolean;
  captureLocalImage(id: string): Promise<PromptResourceInput>;
  client(): PageCapabilityClient;
}
export function objectError(code: 'STALE_SCOPE' | 'NOT_FOUND' | 'UNSUPPORTED' | 'UNAVAILABLE' | 'LIMIT', message: string): never {throw Object.assign(Error(message), {code});}
export function sameSource(left: ObjectSourceRef, right: ObjectSourceRef) {return left.documentId === right.documentId && left.sourceId === right.sourceId && left.scopeId === right.scopeId && left.kind === right.kind;}
export function objectMethods(kind: ObjectSourceRef['kind']) {
  return ['objects.describe', 'objects.read', ...(kind === 'resource' ? [] : ['objects.capture']),
    ...(['html', 'component', 'local-component', 'canvas-object'].includes(kind) ? ['objects.captureImage'] : []),
    ...(['html', 'component', 'local-component', 'canvas-object'].includes(kind) ? ['objects.getAtPoint'] : []),
    ...(kind === 'component' ? ['objects.getOperations', 'objects.invokeOperation'] : [])];
}
export type ResolvedSource = {ref: ObjectSourceRef; scene?: CanvasScene; runtime?: PageV2Scope; generation?: number};

/** @aiPurpose Supply source discovery and revocable resolution. @aiUsage A source reference never grants more authority than its original provider. */
export function createObjectSources(ports: ObjectPorts) {
  const ref = (kind: ObjectSourceRef['kind'], sourceId: string, scopeId: string): ObjectSourceRef => ({documentId: ports.documentId, kind, sourceId, scopeId});
  const describe = (source: ObjectSourceRef, label: string, library?: ObjectSource['library']): ObjectSource => ({source, label, ...(library ? {library} : {}), methods: ['objects.query', ...objectMethods(source.kind)]});
  const stateScope = (runtime: PageV2Scope, generation: number) => `${runtime.key}:state:${generation}`;
  return {
    async list() {
      ports.assertCurrent();
      const items = [describe(ref('html', 'html', ports.html().scopeId), 'HTML'), describe(ref('resource', 'resources', ports.documentId), 'Frozen resources')], gaps: string[] = [];
      const runtime = ports.runtime();
      if (ports.localEnabled() && !runtime?.isCurrent()) {
        const local = await ports.client().runtime.local.list({});
        if (local.snapshot.components.length) items.push(describe(ref('local-component', 'react-local', ports.localScopeId), 'Local React (read only)'));
        else if (local.snapshot.reason) gaps.push(`Local React discovery unavailable: ${local.snapshot.reason}`);
      }
      if (runtime?.isCurrent()) {
        items.push(describe(ref('component', 'runtime', runtime.key), 'Instrumented React'));
        try {
          const states = await ports.client().runtime.rpc.get_state_sources({sessionId: runtime.session.id, params: {}});
          if (!runtime.isCurrent()) objectError('STALE_SCOPE', 'Runtime changed during source discovery');
          items.push(describe(ref('state-source', 'runtime-state', stateScope(runtime, states.generation)), 'Registered state sources'));
        } catch (error) {gaps.push(`State source discovery unavailable: ${error instanceof Error ? error.message : 'request failed'}`);}
      }
      for (const scene of canvasScenes(ports.document)) if (scene.isCurrent()) items.push(describe(ref('canvas-object', scene.id, scene.id), scene.label, scene.adapter.kind));
      ports.assertCurrent();
      return {items: items.slice(0, 64), truncated: items.length > 64, gaps};
    },
    async resolve(source: ObjectSourceRef): Promise<ResolvedSource> {
      ports.assertCurrent();
      if (source.documentId !== ports.documentId) objectError('STALE_SCOPE', 'Object source belongs to another Page host or Document');
      if (source.kind === 'html' && source.sourceId === 'html' && source.scopeId === ports.html().scopeId && ports.html().isCurrent()) return {ref: source};
      if (source.kind === 'resource' && source.sourceId === 'resources' && source.scopeId === ports.documentId) return {ref: source};
      if (source.kind === 'local-component' && source.sourceId === 'react-local' && source.scopeId === ports.localScopeId && ports.localEnabled()) return {ref: source};
      if (source.kind === 'canvas-object') {
        const scene = canvasScenes(ports.document).find(scene => scene.id === source.sourceId && scene.id === source.scopeId && scene.isCurrent());
        if (scene) return {ref: source, scene};
      }
      const runtime = ports.runtime();
      if (runtime?.isCurrent()) {
        if (source.kind === 'component' && source.sourceId === 'runtime' && source.scopeId === runtime.key) return {ref: source, runtime};
        if (source.kind === 'state-source' && source.sourceId === 'runtime-state') {
          const states = await ports.client().runtime.rpc.get_state_sources({sessionId: runtime.session.id, params: {}});
          ports.assertCurrent();
          if (runtime.isCurrent() && source.scopeId === stateScope(runtime, states.generation)) return {ref: source, runtime, generation: states.generation};
        }
      }
      return objectError('STALE_SCOPE', 'Original object source ended or changed; rediscover its current scope');
    },
  };
}
