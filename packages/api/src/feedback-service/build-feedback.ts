/** @aiPurpose Read scoped build progress and close only the comments in a confirmed basis. */
import {createHash} from 'node:crypto';
import {currentDocumentFingerprint, type CurrentDocument} from '@dancingai/feedback/model';
import {recordAdmission} from './admission.js';
import type {CloseSourceBuildFeedbackInput, CloseSourceBuildFeedbackResult, SourceBuildFeedbackProgress, SourceBuildProgressQuery} from './contract.js';
import {feedbackSourceCaptureSchema, sourceBuildSchema, type SourceBuild} from './source-position.js';
import type {FeedbackServiceSpaceConfiguration} from './provider.js';

const maxComments = 1000;
const closeable = (status: unknown): status is 'open' | 'addressed' => status === 'open' || status === 'addressed';
type Candidate = {address: string; status: 'open' | 'addressed'; revision: string};
type Group = {finished: number; unfinished: number; candidates: Candidate[]};

function reportedBuilds({metadata}: CurrentDocument): SourceBuild[] {
  const marker = metadata.feedbackService as {sourceBuild?: unknown; sourceCapture?: unknown} | undefined;
  if (marker?.sourceBuild !== undefined) {
    const build = sourceBuildSchema.safeParse(marker.sourceBuild);
    return build.success ? [build.data] : [];
  }
  const capture = feedbackSourceCaptureSchema.safeParse(marker?.sourceCapture);
  const builds = capture.data?.positions.flatMap(({evidence}) => evidence.kind === 'generated' && evidence.build ? [evidence.build] : []) ?? [];
  return [...new Map(builds.map(build => [JSON.stringify([build.projectId, build.buildId]), build])).values()];
}

function makeBasis(serverId: string, spaceId: string, build: SourceBuild, candidates: Candidate[]) {
  const members = [...candidates].sort((a, b) => a.address < b.address ? -1 : a.address > b.address ? 1 : 0)
    .map(({address, status, revision}) => [address, status, revision]);
  return createHash('sha256').update(JSON.stringify([serverId, spaceId, build.projectId, build.buildId, members])).digest('hex');
}

// One file may contain several comments. Closing one must not change its siblings' revisions.
const commentRevision = currentDocumentFingerprint;

async function readGroups(space: FeedbackServiceSpaceConfiguration, serverId: string, projectId: string, buildIds: string[], authorize: () => Promise<void>, signal?: AbortSignal) {
  const admits = recordAdmission(space, serverId);
  const groups = new Map<string, Group>(buildIds.map(id => [id, {finished: 0, unfinished: 0, candidates: []}]));
  const provenance = new Map<string, {revision?: string; ids: string[]}>();
  await authorize();
  const result = await space.feedback.listDirectory({directory: space.directory, schema: 'feedback-annotation', indexed: true, limit: maxComments,
    ...(buildIds.length === 1 ? {sourceBuild: {projectId, buildId: buildIds[0]!, serverId, spaceId: space.id}} : {}),
    admit: async document => {
      signal?.throwIfAborted();
      const builds = reportedBuilds(document);
      const ids = builds.filter(build => build.projectId === projectId && groups.has(build.buildId)).map(build => build.buildId);
      if (!ids.length || !await admits(document.address, document)) return false;
      provenance.set(document.address, {ids, ...(builds.length === 1 && closeable(document.metadata.status) ? {revision: await commentRevision(document)} : {})});
      return true;
    }});
  await authorize();
  if (!('items' in result)) throw new Error('Build feedback unavailable');
  for (const item of result.items) {
    const origin = provenance.get(item.address);
    if (!origin) continue;
    for (const id of origin.ids) {
      const group = groups.get(id)!;
      if (item.status === 'resolved' || item.status === 'closed') group.finished++;
      else group.unfinished++;
      if (origin.revision && closeable(item.status)) group.candidates.push({address: item.address, status: item.status, revision: origin.revision});
    }
  }
  return {groups, complete: result.coverage.complete && !result.coverage.truncated};
}

/** @aiPurpose Count visible comments once per requested build. @aiUsage May return lower bounds; a missing basis never authorizes closure. */
export async function readBuildFeedbackProgress(space: FeedbackServiceSpaceConfiguration, serverId: string, input: SourceBuildProgressQuery,
  authorize: () => Promise<void>, canClose: boolean, signal?: AbortSignal): Promise<SourceBuildFeedbackProgress> {
  const {groups, complete} = await readGroups(space, serverId, input.projectId, input.buildIds, authorize, signal);
  const items = [...groups].map(([buildId, {finished, unfinished, candidates}]) => ({
    buildId, finished, unfinished, closable: candidates.length,
    ...(canClose && complete && candidates.length ? {basis: makeBasis(serverId, space.id, {projectId: input.projectId, buildId}, candidates)} : {}),
  }));
  return {serverId, spaceId: space.id, projectId: input.projectId, complete, items};
}

/** @aiPurpose Revalidate the confirmed comment set inside the portable write lane. @aiUsage The caller owns the durable request journal and does not replay interrupted effects. */
export async function closeBuildFeedback(space: FeedbackServiceSpaceConfiguration, serverId: string, input: CloseSourceBuildFeedbackInput,
  authorize: () => Promise<void>, signal: AbortSignal | undefined, checkpoint: (result: CloseSourceBuildFeedbackResult) => Promise<void>): Promise<CloseSourceBuildFeedbackResult> {
  const scope = {serverId, spaceId: space.id, originalRequest: input}, {build} = input;
  const publication = await space.readSourceBuilds?.({spaceId: space.id, buildId: build.buildId}, signal);
  if (publication?.projectId !== build.projectId || !publication.items.some(item => item.buildId === build.buildId))
    return {...scope, state: 'refused', reason: 'changed'};
  const {groups, complete} = await readGroups(space, serverId, build.projectId, [build.buildId], authorize, signal);
  if (!complete) return {...scope, state: 'refused', reason: 'incomplete'};
  const candidates = groups.get(build.buildId)!.candidates;
  if (candidates.length !== input.count || makeBasis(serverId, space.id, build, candidates) !== input.basis)
    return {...scope, state: 'refused', reason: 'changed'};
  const admits = recordAdmission(space, serverId);
  let closed = 0, unconfirmed = 0;
  for (const candidate of candidates) {
    let started = false;
    try {
      await authorize();
      const value = await space.feedback.service.queries.read(candidate.address);
      const read = 'items' in value ? value.items[0] : undefined;
      if (read?.state !== 'valid' || read.record.metadata.status !== candidate.status ||
          await commentRevision(read.record) !== candidate.revision ||
          !await admits(candidate.address, read.record)) continue;
      const [current, ...others] = reportedBuilds(read.record);
      if (others.length || current?.projectId !== build.projectId || current.buildId !== build.buildId) continue;
      await authorize();
      await checkpoint({...scope, state: 'partial', closed, unconfirmed: 1, remaining: candidates.length - closed - 1});
      await authorize();
      started = true;
      const result = await space.feedback.service.setStatus(candidate.address, 'closed', candidate.revision);
      if (result.ok) closed++;
      else if (result.effect !== 'none') unconfirmed++;
      started = false;
      await checkpoint({...scope, state: 'partial', closed, unconfirmed, remaining: candidates.length - closed - unconfirmed});
    } catch {if (started) unconfirmed++; break;}
    if (unconfirmed || signal?.aborted) break;
  }
  const left = candidates.length - closed - unconfirmed;
  return left || unconfirmed ? {...scope, state: 'partial', closed, unconfirmed, remaining: left} : {...scope, state: 'complete', closed};
}
