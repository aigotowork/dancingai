/** @aiPurpose Map saved Context observations to the new product while preserving native lane results, exact provenance and missing material. */
import type {FeedbackContextList, FeedbackContextRead} from '@dancingai/api/feedback';
export type ContextReference = FeedbackContextList['items'][number];
export type ContextLane = FeedbackContextRead['lane'];
export type ContextItemView = {
  source: ContextReference; resourceAddress: string; label: string; page: ContextReference['summary']['page'];
  capturedAt: string; kind: ContextReference['summary']['kind']; basis: ContextReference['summary']['basis']; lanes: ContextLane[];
};
/** @aiPurpose Preserve catalogue order, raw timestamp and source labels. @aiUsage CapturedAt is not reformatted or used to infer an online session; media bytes remain independent native reads. */
export function contextItemView(source: ContextReference): ContextItemView {
  return {source, resourceAddress: source.resourceAddress, label: source.summary.label, page: source.summary.page,
    capturedAt: source.summary.capturedAt, kind: source.summary.kind, basis: source.summary.basis, lanes: source.summary.lanes};
}
export type ContextDirectoryView = {
  source?: FeedbackContextList; items: ContextItemView[]; selectedResource: string; selected?: ContextItemView;
  search: string; error?: string; pending: boolean; complete?: boolean; unavailable?: number;
};
/** @aiPurpose Search only observed catalogue facts and preserve an explicit missing selection. @aiUsage Undefined source means unobserved, [] means observed empty; search never changes selected identity or claims coverage beyond the native catalogue. */
export function contextDirectoryView(source: FeedbackContextList | undefined, selectedResource: string, search = '', error?: string): ContextDirectoryView {
  const query = search.trim().toLocaleLowerCase(), all = source?.items.map(contextItemView) ?? [];
  return {source, selectedResource, selected: all.find(item => item.resourceAddress === selectedResource), search, error,
    pending: !source && !error, complete: source?.complete, unavailable: source?.unavailable,
    items: all.filter(item => !query || [item.resourceAddress, item.label, item.page.url, item.page.title].some(value => value.toLocaleLowerCase().includes(query)))};
}
export type ContextReadingView =
  | {state: 'pending'; resourceAddress: string; lane: ContextLane}
  | {state: 'error'; resourceAddress: string; lane: ContextLane; message: string; retained?: FeedbackContextRead}
  | {state: 'observed'; resourceAddress: string; lane: ContextLane; source: FeedbackContextRead};
/** @aiPurpose Keep pending/observation errors separate from saved native available/unavailable/not-found results. @aiUsage A retained result is shown only for the exact requested resource/lane; do not decode a different lane or manufacture missing source/state/visual values. */
export function contextReadingView(resourceAddress: string, lane: ContextLane, source?: FeedbackContextRead, error?: string): ContextReadingView {
  const original = source?.resourceAddress === resourceAddress && source.lane === lane ? source : undefined;
  if (error) return {state: 'error', resourceAddress, lane, message: error, retained: original};
  return original ? {state: 'observed', resourceAddress, lane, source: original} : {state: 'pending', resourceAddress, lane};
}
/** @aiPurpose Preserve the native read input verbatim through catalogue and Feedback evidence entry points. @aiUsage scope comes from the current admission, resourceAddress from an explicit reference/selection, lane from local view memory. */
export function contextReadInput(spaceId: string, resourceAddress: string, lane: ContextLane) {return {spaceId, resourceAddress, lane};}
