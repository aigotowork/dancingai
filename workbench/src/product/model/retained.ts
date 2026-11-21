/** @aiPurpose Project real configured Source text and closed-history reads with their original identity, version and incomplete/absent meanings. */
import type {SourceFilesClient, SourceFileSaveInput} from '@dancingai/api/local-source';
import type {FeedbackHistoryClient, FeedbackHistorySource} from '@dancingai/api/feedback-history';
import type {HistoryAddress, HistoryPage, HistoryResult} from '@dancingai/feedback/history-reading';
import type {ConfiguredSource} from '../../../local/ui/src/files/composition/configuration';

export type SourceListing = Awaited<ReturnType<SourceFilesClient['list']>>;
export type SourceTextRead = Awaited<ReturnType<SourceFilesClient['read']>>;
/** @aiPurpose Keep the configured source distinct from a directory observation. @aiUsage Entries retain source-relative paths/kinds in provider order; absence of a read is pending, native unavailable is retained, and an unconfigured source cannot be inferred from a browser path. */
export function sourceDirectoryView(source: ConfiguredSource | undefined, directory: string, value?: SourceListing, error?: string) {
  return {source, directory, value, error, state: !source ? 'unconfigured' as const : error ? 'error' as const : !value ? 'pending' as const : value.state,
    entries: value?.state === 'available' ? value.entries : [], complete: value?.state === 'available' ? value.complete : undefined};
}
/** @aiPurpose Present text without dropping the original version or read-only grant. @aiUsage writable requires both configured Source and current read; a native version token is not a draft revision. Never substitute sample file text. */
export function sourceTextView(source: ConfiguredSource | undefined, path: string, value?: SourceTextRead, error?: string) {
  return {source, path, value, error, state: !source ? 'unconfigured' as const : error ? 'error' as const : !value ? 'pending' as const : value.state,
    content: value?.state === 'available' ? value.content : undefined, version: value?.state === 'available' ? value.version : undefined,
    writable: Boolean(source?.writable && value?.state === 'available' && value.writable)};
}
/** @aiPurpose Construct an actual Source read from explicitly selected caller identity. @aiUsage Current source client may already bind instanceId; provider scope is supplied through the public client, never a system path inferred from a Context source location. */
export function sourceReadInput(instanceId: string, sourceId: string, path: string): Parameters<SourceFilesClient['read']>[0] {return {instanceId, sourceId, path};}
export type HistoryListing = Awaited<ReturnType<FeedbackHistoryClient['list']>>;
export type HistoryItemView = {source: HistoryPage['records'][number]; address: HistoryAddress; key: string};
/** @aiPurpose Keep history versions and continuation within the exact selected immutable copy. @aiUsage total and nextOffset retain native meaning; neither heads nor latest versions are inferred and no method writes history. */
export function historyPageView(selection: FeedbackHistorySource, value?: HistoryResult<HistoryPage>, error?: string) {
  return {selection, value, error, state: error ? 'error' as const : !value ? 'pending' as const : value.status,
    items: value?.status === 'available' ? value.value.records.map(source => ({source, address: source.address, key: JSON.stringify([selection.sourceId, selection.snapshotId, source.address.kind, source.address.id, source.address.version])})) : [],
    total: value?.status === 'available' ? value.value.total : undefined, nextOffset: value?.status === 'available' ? value.value.nextOffset : undefined};
}
/** @aiPurpose Carry exact original history identity to the public read. @aiUsage selection must come from the admitted client.session.sources; matching labels do not authorize another snapshot. */
export function historyReadSelection(client: FeedbackHistoryClient, sourceId: string, snapshotId: string): FeedbackHistorySource | undefined {
  return client.session.sources.some(source => source.sourceId === sourceId && source.snapshotId === snapshotId) ? {sourceId, snapshotId} : undefined;
}
/** @aiPurpose Name the original Source save carrier without a second request representation. @aiUsage Reuse the existing sourceFilesContract parser and controller's native receipt comparison; this alias does not implement a save. */
export type SourceSaveRequest = SourceFileSaveInput;
