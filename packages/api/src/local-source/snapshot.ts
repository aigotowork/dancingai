/** Portable evidence of current filesystem text; it never claims to match a served build. */
import {sourceSnapshotSchema, type SourceSnapshot, type SourceFilesClient} from './contract.js';

type SourceAttachment = {name: string; mediaType: string; bytes: Uint8Array};
type Read = Extract<Awaited<ReturnType<SourceFilesClient['read']>>, {state: 'available'}>;
export function sourceSnapshotAttachment(value: Read & {instanceId: string; sourceId: string; path: string}): SourceAttachment {
  const {instanceId, sourceId, path, content, version, digest, capturedAt} = value;
  return jsonSourceAttachment({format: 'dancingai-source-snapshot/1', basis: 'current-filesystem', buildMatch: 'unverified', files: [{instanceId, sourceId, path, content, version, digest, capturedAt}], gaps: []});
}
export function jsonSourceAttachment(value: SourceSnapshot): SourceAttachment {
  const bytes = new TextEncoder().encode(JSON.stringify(sourceSnapshotSchema.parse(value)));
  return {name: 'source-snapshot.json', mediaType: 'application/json', bytes};
}
