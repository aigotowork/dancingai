/** @aiPurpose Admit exact original-source history reads from explicitly configured extension origins. */
import {randomUUID} from 'node:crypto';
import {canonicalJson} from '@dancingai/feedback/history-model';
import type {FeedbackHistoryReader} from '@dancingai/feedback/history-reading';
import type {BrowserRecoverySource, BrowserRecoveryGrant, BrowserRecoverySession} from './contracts.js';
import {finiteReadingBinding} from '../reading-http.js';
import {validateRecoveryReadingRequest} from '../reading-validators.js';
/** @aiPurpose Mount independent snapshot readers without old write providers. @aiUsage Host selects and authorizes each source/full Actor and Origin; IDB values never create authority. Readers remain host-owned. */
export function createBrowserRecoveryBinding(options: {instanceId: string; origin(): string; extensionOrigins: readonly string[];
  sources: readonly {source: BrowserRecoverySource; reader: FeedbackHistoryReader}[];
}) {
  const sources = options.sources.map(value => ({source: structuredClone(value.source), reader: value.reader}));
  if (sources.length > 16 || new Set(sources.map(value => value.source.sourceId)).size !== sources.length || sources.some(value => value.source.target.projectId !== value.reader.selection.project.projectId || value.source.target.backend !== value.reader.selection.backend)) throw new Error('Select at most 16 distinct original sources with matching reader project/backend.');
  const origins = new Set(options.extensionOrigins);
  if ([...origins].some(value => !/^chrome-extension:\/\/[a-p]{32}$/.test(value))) throw new Error('Use exact configured extension origins.');
  const grants = new Map<string, {origin: string; entry: typeof sources[number]}>();
  const session: BrowserRecoverySession = {protocol: 'browser-recovery/1', instanceId: options.instanceId, sources: sources.map(value => value.source)};
  return finiteReadingBinding({prefix: '/api/v1/browser-recovery/', actions: ['session', 'bind', 'receipt', 'read', 'evidence'], origin: options.origin, allowOrigin: value => origins.has(value), postSession: true,
    async handle(action, input, origin) {
      if (!validateRecoveryReadingRequest({action, input})) throw new Error('Invalid original historical read request.');
      if (!origins.has(origin)) throw new Error('Only an explicitly configured original extension can read this source.');
      if (action === 'session') return session;
      if (input.instanceId !== options.instanceId) throw new Error('Original reader generation changed.');
      if (action === 'bind') {
        const entry = sources.find(value => value.source.sourceId === input.sourceId);
        if (!entry || input.profileId !== entry.source.profileId || canonicalJson(input.target) !== canonicalJson(entry.source.target)) throw new Error('Original profile, store, project or full Actor differs.');
        if (grants.size >= 64) throw new Error('Original reader binding budget reached.');
        const bindingId = randomUUID(); grants.set(bindingId, {origin, entry});
        return {instanceId: options.instanceId, bindingId, source: entry.source} satisfies BrowserRecoveryGrant;
      }
      const binding = grants.get(input.bindingId);
      if (!binding || binding.origin !== origin) throw new Error('Original reader binding is unavailable.');
      const {source, reader} = binding.entry;
      if (action === 'receipt') {
        if (!input.key || input.key.projectId !== source.target.projectId || input.key.actorId !== source.target.actor.actorId) throw new Error('Original receipt key differs from the admitted source.');
        return reader.receipt(input.key);
      }
      if (action === 'read') return reader.read(input.address);
      const result = await reader.evidence(input.selection);
      if (result.status !== 'available' || result.value.representation.kind !== 'bytes') return result;
      const {bytes, ...representation} = result.value.representation;
      return {...result, value: {...result.value, representation: {...representation, base64: Buffer.from(bytes).toString('base64')}}};
    }, async dispose() {grants.clear();},
  });
}
