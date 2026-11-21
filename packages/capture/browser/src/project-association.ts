/** @aiPurpose Validates explicit Browser source association against the acquired project's public Client. */
import { canonicalJson, type JsonValue, type SourceConnection } from '@dancingai/feedback/history-model';
import type { SourceDescriptor, SourceResult } from '../../src/index.js';
import type { BrowserProjectSession, BrowserProjectTarget } from './project-contract.js';

/** @aiPurpose Compares the entire original provider/project/caller identity. @aiUsage A changed label or current selection cannot authorize target substitution during recovery. */
export function sameBrowserProjectTarget(left: BrowserProjectTarget, right: BrowserProjectTarget): boolean {
  return canonicalJson(left as unknown as JsonValue) === canonicalJson(right as unknown as JsonValue);
}

/** @aiPurpose Discovers explicit existing Browser connections without claiming a shared read snapshot. @aiUsage Query failures remain failures; current membership cannot reconstruct a missing registration receipt. */
export async function discoverBrowserSources(session: BrowserProjectSession, signal?: AbortSignal): Promise<SourceResult<ReadonlyArray<SourceConnection>>> {
  const project = await session.client.getProject({ signal });
  if (!project.ok) return { ok: false, error: { code: 'unavailable', message: JSON.stringify(project.error) } };
  if (project.value.projectId !== session.target.projectId || session.invalidated.aborted) return { ok: false, error: { code: 'context-changed', message: 'The acquired project changed or closed.' } };
  const sources: SourceConnection[] = [];
  for (const id of project.value.sourceIds) {
    const source = await session.client.getSource(id, { signal });
    if (!source.ok) return { ok: false, error: { code: 'unavailable', message: `Source ${id} could not be read: ${JSON.stringify(source.error)}` } };
    if (source.value.sourceType === 'browser') sources.push(structuredClone(source.value));
  }
  return session.invalidated.aborted ? { ok: false, error: { code: 'context-changed', message: 'The source session closed.' } } : { ok: true, value: sources };
}

/** @aiPurpose Revalidates the selected active source and actual adapter descriptor before capture approval. @aiUsage Exact type/version/profile and project membership are required; URL and page descriptors grant no authority. */
export async function associateBrowserSource(session: BrowserProjectSession, source: SourceConnection, descriptor: SourceDescriptor, signal?: AbortSignal): Promise<SourceResult<SourceConnection>> {
  const discovered = await discoverBrowserSources(session, signal);
  if (!discovered.ok) return discovered;
  const current = discovered.value.find(item => item.sourceId === source.sourceId);
  if (!current || canonicalJson(current as unknown as JsonValue) !== canonicalJson(source as unknown as JsonValue)) return { ok: false, error: { code: 'context-changed', message: 'Selected source changed; explicitly choose it again.' } };
  if (current.status !== 'active' || current.projectId !== session.target.projectId || current.sourceType !== 'browser' ||
    current.sourceVersion !== descriptor.sourceVersion ||
    canonicalJson(current.profile as unknown as JsonValue) !== canonicalJson(descriptor.profile as unknown as JsonValue)) {
    return { ok: false, error: { code: 'invalid-input', message: 'Source is inactive, outside this project, or incompatible with the actual Browser adapter.' } };
  }
  return { ok: true, value: structuredClone(current) };
}
