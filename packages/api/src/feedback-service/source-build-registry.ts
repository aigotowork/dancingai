/** Source-build publication, catalogue and resolution shared by the Node and Fetch hosts. */
import {TraceMap, originalPositionFor} from '@jridgewell/trace-mapping';
import {directResolution, sourceBuildPublicationSchema, sourceBuildCursorSchema, originalSourceLocationSchema,
  type FeedbackSourceCapture, type FeedbackSourceResolution, type SourceBuildPublication, type SourceBuildSummary, type SourceBuildCursor} from './source-position.js';
import {jsonReply, readJsonBody, type HttpInput} from '../service/http.js';

export const maxSourceBuildBytes = 16 * 1024 * 1024;
export type PublishState = 'published' | 'unchanged' | 'conflict' | 'unauthorized';
export function sourcePublicationHandler(projectId: string,
    publish: (publication: SourceBuildPublication, recheck: () => Promise<boolean>) => Promise<PublishState>) {
  return async (input: HttpInput, authorize: () => Promise<boolean>) => {
    const refuse = (status: number, error: string) => {input.discard(); return jsonReply(status, {error});};
    if (input.method !== 'POST') return refuse(405, 'method-not-allowed');
    if (input.header('origin') !== undefined || input.header('sec-fetch-site') !== undefined || !await authorize())
      return refuse(401, 'publication-not-authorized');
    let publication: SourceBuildPublication;
    try {
      if (input.header('content-type')?.split(';')[0] !== 'application/json' || input.header('content-encoding')) throw Error('Expected JSON');
      publication = sourceBuildPublicationSchema.parse(await readJsonBody(input, maxSourceBuildBytes, true));
    } catch {return refuse(400, 'invalid-source-build');}
    if (publication.projectId !== projectId) return refuse(403, 'project-not-admitted');
    try {
      const state = await publish(publication, authorize);
      if (state === 'unauthorized') return refuse(401, 'publication-not-authorized');
      if (state === 'conflict') return refuse(409, 'build-already-published');
      return jsonReply(200, {projectId, buildId: publication.buildId, state, scripts: publication.scripts.length});
    } catch {return refuse(503, 'source-publication-unavailable');}
  };
}

export function normalizedPublication(publication: SourceBuildPublication) {
  return {...publication, scripts: [...publication.scripts].sort((a, b) => a.url.localeCompare(b.url))};
}
export function sourceBuildSummary(publication: SourceBuildPublication, publishedAt: string | null): SourceBuildSummary {
  return {projectId: publication.projectId, buildId: publication.buildId, ...(publication.commit ? {commit: publication.commit} : {}),
    publishedAt, scripts: publication.scripts.length};
}
function compareBuilds(a: SourceBuildCursor, b: SourceBuildCursor) {
  const date = (b.publishedAt ? Date.parse(b.publishedAt) : -Infinity) - (a.publishedAt ? Date.parse(a.publishedAt) : -Infinity);
  return date || (a.buildId < b.buildId ? 1 : a.buildId > b.buildId ? -1 : 0);
}
export async function sourceBuildCatalogue(projectId: string, entries: AsyncIterable<SourceBuildSummary | undefined>, limit: number, after?: SourceBuildCursor) {
  const cursor = after && sourceBuildCursorSchema.parse(after);
  const values: SourceBuildSummary[] = []; let unavailable = 0;
  for await (const record of entries) {
    if (!record) {unavailable++; continue;}
    if (!cursor || compareBuilds(record, cursor) > 0) values.push(record);
    if (values.length === limit + 64) {values.sort(compareBuilds); values.length = limit + 1;}
  }
  values.sort(compareBuilds);
  const items = values.slice(0, limit), last = items.at(-1);
  return {projectId, items, unavailable, ...(last && values.length > limit ? {nextCursor: {buildId: last.buildId, publishedAt: last.publishedAt}} : {})};
}

export function sourcePositionResolver(projectId: string, read: (buildId: string) => Promise<SourceBuildPublication | undefined>) {
  return async (capture: FeedbackSourceCapture): Promise<FeedbackSourceResolution[]> => {
    const positions: FeedbackSourceResolution[] = [];
    const groups = new Map<string, {index: number; markerId: number; evidence: Extract<FeedbackSourceCapture['positions'][number]['evidence'], {kind: 'generated'}>}[]>();
    for (const [index, {markerId, evidence}] of capture.positions.entries()) {
      if (evidence.kind !== 'generated' || evidence.build?.projectId !== projectId) {
        positions[index] = directResolution(markerId, evidence);
        continue;
      }
      const id = evidence.build.buildId, group = groups.get(id) ?? [];
      group.push({index, markerId, evidence}); groups.set(id, group);
    }
    for (const [buildId, group] of groups) {
      const maps = new Map<string, TraceMap>();
      let publication: SourceBuildPublication | undefined, unavailable = false;
      try {
        publication = await read(buildId);
        unavailable = !!publication && (publication.projectId !== projectId || publication.buildId !== buildId);
      } catch {unavailable = true;}
      for (const {index, markerId, evidence} of group) {
        const identity = {markerId, build: evidence.build!};
        if (unavailable || !publication) {
          positions[index] = {...identity, outcome: {state: unavailable ? 'unavailable' : 'missing-build'}};
          continue;
        }
        const script = publication.scripts.find(item => item.url === evidence.script);
        if (!script) {positions[index] = {...identity, outcome: {state: 'unknown-script'}}; continue;}
        try {
          let map = maps.get(script.url);
          if (!map) {map = new TraceMap(script.map); maps.set(script.url, map);}
          const original = originalPositionFor(map, {line: evidence.line, column: evidence.column});
          const location = originalSourceLocationSchema.safeParse({file: original.source, line: original.line, column: original.column});
          positions[index] = {...identity, outcome: location.success ? {state: 'located', basis: 'source-map', location: location.data} : {state: 'unmapped'}};
        } catch {positions[index] = {...identity, outcome: {state: 'unavailable'}};}
      }
    }
    return positions;
  };
}
