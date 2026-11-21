/** @aiPurpose Coordinates trusted Browser project selection, frozen approval and original-intent delivery. */
import { asClientMutationId, canonicalJson, type JsonValue, type SourceConnection } from '@dancingai/feedback/history-model';
import type { CaptureGraph, CommandRequest, ResourceChoice, ResourceMatch } from '@dancingai/feedback/clients';
import { bindCaptureFacts, type CaptureFacts, type SourceDescriptor, type SourceResult } from '../../src/index.js';
import type {CaptureDeliveryOutcome} from '../../delivery/index.js';
import type { BrowserProjectHostPort, BrowserProjectProfile, BrowserProjectSession } from './project-contract.js';
import { associateBrowserSource, discoverBrowserSources, sameBrowserProjectTarget } from './project-association.js';
import type { BrowserCaptureIntent, BrowserIntentRetention, BrowserIntentStore } from './pending-intent.js';
import { dispatchBrowserCapture, recoverBrowserCapture } from './submission.js';

/** @aiPurpose Presents a frozen capture and authoritative resource/gap query for explicit approval. @aiUsage The original untrusted page facts grant no authority; trusted UI must separately select resource and accept gaps. */
export type BrowserProjectPreview = {
  readonly id: string;
  readonly generation: number;
  readonly facts: CaptureFacts;
  readonly graph: CaptureGraph;
  readonly resource: ResourceMatch;
  readonly gaps: CommandRequest<'submitCapture'>['acceptedGaps'];
};

/** @aiPurpose Freezes only the user's approved body/resource/gap decisions. @aiUsage No implicit Review member or submit action is included. */
export type BrowserProjectApproval = {
  readonly previewId: string;
  readonly body: CommandRequest<'submitCapture'>['body'];
  readonly resourceChoice: ResourceChoice;
  readonly acceptedMissingEvidenceKeys: ReadonlyArray<string>;
  readonly acceptedGaps: CommandRequest<'submitCapture'>['acceptedGaps'];
};

/** @aiPurpose Supplies the trusted host's required runtime and storage dependencies. @aiUsage One worker owns this instance; the descriptor must identify the actual accepted Browser adapter. */
export type BrowserProjectHostOptions = {
  readonly port: BrowserProjectHostPort;
  readonly store: BrowserIntentStore;
  readonly descriptor: SourceDescriptor;
  readonly retention: BrowserIntentRetention;
};

const error = (message: string) => ({ ok: false as const, error: { code: 'unavailable' as const, message } });
const json = (value: unknown) => canonicalJson(value as JsonValue);

/** @aiPurpose Composes explicit association with atomic capture admission and query-only recovery. @aiUsage Call only from an extension-origin worker; serial UI generations cannot retarget original intents or late receipts. */
export function createBrowserProjectHost(options: BrowserProjectHostOptions) {
  let generation = 0, previewGeneration = 0, session: BrowserProjectSession | undefined, profile: BrowserProjectProfile | undefined;
  let selected: SourceConnection | undefined, preview: BrowserProjectPreview | undefined;
  let closed = false;
  const invalidatePreview = () => { previewGeneration++; preview = undefined; };
  const current = () => {
    if (closed || !session || session.invalidated.aborted || !profile) throw new Error('Choose an available configured project first.');
    return { session, profile, generation };
  };
  const fresh = (expected: number, expectedSession: BrowserProjectSession) => {
    if (closed || generation !== expected || session !== expectedSession || expectedSession.invalidated.aborted) throw new Error('Project/source/session changed; stale result discarded.');
  };
  const guarded = async <T>(operation: () => Promise<SourceResult<T>>): Promise<SourceResult<T>> => {
    try { return await operation(); } catch (reason) { return error(reason instanceof Error ? reason.message : String(reason)); }
  };
  return {
    retention: structuredClone(options.retention),
    descriptor: structuredClone(options.descriptor),
    async profiles(): Promise<SourceResult<ReadonlyArray<BrowserProjectProfile>>> {
      return guarded(async () => {
        const result = await options.port.listProfiles();
        return result.ok ? { ok: true, value: structuredClone(result.value) } : error(JSON.stringify(result.error));
      });
    },
    async open(chosen: BrowserProjectProfile): Promise<SourceResult<ReadonlyArray<SourceConnection>>> {
      const next = ++generation;
      selected = undefined; invalidatePreview();
      const previous = session; session = undefined; profile = undefined;
      return guarded(async () => {
        if (closed) return error('Project host is closed.');
        if (previous) {
          const released = await previous.close();
          if (!released.ok) return error(`Previous provider close was not confirmed: ${JSON.stringify(released.error)}`);
        }
        const acquired = await options.port.acquire({ profileId: chosen.id, expectedTarget: structuredClone(chosen.target) });
        if (!acquired.ok) return error(JSON.stringify(acquired.error));
        const active = acquired.value;
        if (closed || next !== generation || !sameBrowserProjectTarget(active.target, chosen.target) ||
          active.client.projectId !== chosen.target.projectId || json(active.client.actor) !== json(chosen.target.actor)) {
          await active.close(); return error('Acquired target changed or did not match the entire configured original target.');
        }
        session = active; profile = structuredClone(chosen);
        active.invalidated.addEventListener('abort', () => { if (session === active) { generation++; invalidatePreview(); selected = undefined; } }, { once: true });
        return discoverBrowserSources(active);
      });
    },
    async selectSource(sourceId: string): Promise<SourceResult<SourceConnection>> {
      return guarded(async () => {
        const active = current(), sources = await discoverBrowserSources(active.session);
        if (!sources.ok) return sources;
        fresh(active.generation, active.session);
        const source = sources.value.find(item => item.sourceId === sourceId);
        if (!source) return error('The explicitly chosen source is not in this project.');
        // Read-only history selection may retain an inactive or older source; capture approval revalidates the actual descriptor separately.
        generation++; selected = structuredClone(source); invalidatePreview();
        return { ok: true, value: structuredClone(source) };
      });
    },
    async preview(facts: CaptureFacts): Promise<SourceResult<BrowserProjectPreview>> {
      invalidatePreview();
      const attempt = previewGeneration;
      return guarded(async () => {
        const active = current(), source = selected && structuredClone(selected);
        if (!source) return error('Choose an active compatible Browser source before preview.');
        const frozen = structuredClone(facts);
        if (frozen.source.sourceType !== 'browser' || frozen.source.sourceVersion !== options.descriptor.sourceVersion) return error('Capture adapter descriptor is stale or incompatible.');
        const prior = (await options.store.list()).find(record => record.intent.facts.captureId === frozen.captureId &&
          record.intent.source.sourceId === source.sourceId && sameBrowserProjectTarget(record.intent.target, active.session.target) && record.delivery.status !== 'rejected');
        if (prior) return error(`This original capture already has intent ${prior.intent.id} (${prior.delivery.status}). Recover it first; body edits remain a local working copy and use editBody after confirmed creation.`);
        const association = await associateBrowserSource(active.session, source, options.descriptor);
        if (!association.ok) return association;
        fresh(active.generation, active.session);
        const graph = bindCaptureFacts(frozen, { sourceId: source.sourceId });
        if (!graph.ok) return graph;
        const matched = await active.session.client.previewCapture(graph.value);
        fresh(active.generation, active.session);
        if (attempt !== previewGeneration) return error('Original preview expired; a newer preview or invalidation superseded it.');
        if (!matched.ok) return error(JSON.stringify(matched.error));
        preview = { id: crypto.randomUUID(), generation, facts: frozen, graph: graph.value, resource: matched.value.resource, gaps: matched.value.gaps };
        return { ok: true, value: structuredClone(preview) };
      });
    },
    async approve(input: BrowserProjectApproval): Promise<SourceResult<{ readonly id: string }>> {
      return guarded(async () => {
        const active = current(), attempt = previewGeneration, frozen = preview && structuredClone(preview), source = selected && structuredClone(selected);
        if (!frozen || !source || frozen.id !== input.previewId || frozen.generation !== generation) return error('Original preview expired; review a fresh preview explicitly.');
        if (typeof input.body.text !== 'string' || new TextEncoder().encode(input.body.text).byteLength > 65536) return error('Body exceeds the explicit 64 KiB limit.');
        if (json(input.acceptedGaps) !== json(frozen.gaps)) return error('Approve exactly the visible original gaps before retaining this intent.');
        const missing = frozen.graph.evidence.filter(item => item.state === 'missing').map(item => item.evidenceKey).sort();
        if (json([...input.acceptedMissingEvidenceKeys].sort()) !== json(missing)) return error('Explicit acceptance of every capture-time missing evidence is required.');
        if (input.resourceChoice.kind === 'existing') {
          const found = await active.session.client.getResource(input.resourceChoice.resourceId);
          if (!found.ok) return error('The chosen existing resource is not readable in this project.');
        }
        const valid = await associateBrowserSource(active.session, source, options.descriptor);
        if (!valid.ok) return valid;
        fresh(active.generation, active.session);
        if (attempt !== previewGeneration || preview?.id !== frozen.id) return error('Original preview expired; review a fresh preview explicitly.');
        const mutation = asClientMutationId(frozen.id);
        const intent: BrowserCaptureIntent = {
          version: 1, id: mutation, profileId: active.profile.id, target: structuredClone(active.session.target), source,
          key: { operation: 'submitCapture', projectId: active.session.target.projectId, actorId: active.session.target.actor.actorId, clientMutationId: mutation },
          facts: frozen.facts, createdAt: new Date().toISOString(),
          request: { graph: frozen.graph, body: structuredClone(input.body), resourceChoice: structuredClone(input.resourceChoice),
            acceptedGaps: structuredClone(input.acceptedGaps), acceptedMissingEvidenceKeys: [...input.acceptedMissingEvidenceKeys], stages: [], clientMutationId: mutation },
        };
        await options.store.add(intent);
        // The transaction committed for this original target even if selection changed meanwhile.
        if (preview?.id === frozen.id) invalidatePreview();
        return { ok: true, value: { id: mutation } };
      });
    },
    async intents() { return options.store.list(); },
    async dispatch(id: string, signal?: AbortSignal): Promise<CaptureDeliveryOutcome> { return dispatchBrowserCapture(options.store, current().session, id, signal); },
    async recover(id: string, signal?: AbortSignal): Promise<CaptureDeliveryOutcome> { return recoverBrowserCapture(options.store, current().session, id, signal); },
    /** The worker uses this borrowed handle only for explicit Product actions and exact history. */
    acquired() { return { ...current(), source: selected && structuredClone(selected) }; },
    invalidatePreview,
    async close() {
      if (closed) return;
      closed = true; generation++; invalidatePreview(); selected = undefined;
      const active = session; session = undefined; profile = undefined;
      try { return await active?.close(); } finally { options.store.close(); }
    },
  };
}

/** @aiPurpose Names the callable trusted project host for executable composition. @aiUsage The host is worker-owned and never sent to a page or serialized over extension messaging. */
export type BrowserProjectHost = ReturnType<typeof createBrowserProjectHost>;
