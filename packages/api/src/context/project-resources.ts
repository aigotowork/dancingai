import type {ContextResources} from '@dancingai/inspection-contracts/context';
import type {FeedbackActor, PortableFeedback} from '../feedback-service/provider.js';
export {createContextUploadAccess} from './uploads.js';

export type ProjectContextAccess = {projectId: string; subject: {id: string}; permissions: {read: 'own' | 'project'; import: boolean}};
const unavailable = {ok: false as const, error: {code: 'not_found', message: 'Context unavailable'}};

export function feedbackContextAccess(projectId: string, actor: FeedbackActor): ProjectContextAccess {
  return {projectId, subject: {id: actor.id}, permissions: {read: actor.projectRole === 'submit' ? 'own' : 'project', import: actor.capabilities?.create !== false}};
}

/** Scope manifests and their image records to the exact project and current subject. */
export function projectContextResources(feedback: PortableFeedback, scope: ProjectContextAccess,
  authenticate: () => Promise<ProjectContextAccess | undefined>): ContextResources {
  const admitted = async () => {
    const current = await authenticate();
    return current?.projectId === scope.projectId && current.subject.id === scope.subject.id ? current : undefined;
  };
  const canRead = (access: ProjectContextAccess | undefined, source?: Record<string, unknown>) =>
    access && source?.kind === 'project-context' && source.projectId === scope.projectId &&
      (scope.permissions.read === 'project' && access.permissions.read === 'project' || source.actorId === scope.subject.id);
  return {async importResource(input) {
    if (!scope.permissions.import || !(await admitted())?.permissions.import) return {...unavailable, effect: 'none', steps: []};
    return feedback.importResource({...input, source: {kind: 'project-context', projectId: scope.projectId, actorId: scope.subject.id}});
  }, async readResource(address, options) {
    const access = await admitted();
    if (!access) return unavailable;
    const resource = await feedback.describeResource(address);
    const source = resource.ok ? resource.value.record.metadata.source as Record<string, unknown> | undefined : undefined;
    if (!canRead(access, source) || !canRead(await admitted(), source)) return unavailable;
    return feedback.readResource(address, options);
  }};
}
