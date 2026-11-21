import type { DesignBinding, DesignIssue, DesignManifest, DesignReadQuery, DesignReadResult, DesignReader, DesignReadStatus, DesignSubjectReadQuery, DesignTarget } from './contracts.js';
import { designReadQuerySchema, designSubjectReadQuerySchema } from './schema.js';
import { validateDesignPublication, validateValue } from './validation.js';

function freeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}
function empty(status: DesignReadStatus, issues: DesignIssue[] = [], bindings: DesignBinding[] = []): DesignReadResult {
  return {status, subjects: [], resources: [], scenarios: [], processes: [], relationships: [], bindings, issues};
}
const targetKey = (target: DesignTarget) => JSON.stringify([target.kind, target.id]);
const issue = (code: string, message: string): DesignIssue => ({path: '/', code, message});

function project(manifest: DesignManifest, ids: Set<string>, bindings: DesignBinding[], issues: DesignIssue[]): DesignReadResult {
  const subjects = manifest.subjects.filter(subject => ids.has(subject.id));
  const scenarioIds = new Set(subjects.flatMap(subject => subject.scenarioIds ?? []));
  const processIds = new Set(subjects.flatMap(subject => subject.processIds ?? []));
  const processes = (manifest.processes ?? []).filter(process => processIds.has(process.id) || process.subjectIds.some(id => ids.has(id)) || process.steps.some(step => step.subjectIds?.some(id => ids.has(id))));
  for (const process of processes) for (const step of process.steps) if (step.scenarioId) scenarioIds.add(step.scenarioId);
  const scenarios = (manifest.scenarios ?? []).filter(scenario => scenarioIds.has(scenario.id) || scenario.subjectIds.some(id => ids.has(id)));
  const resourceIds = new Set([
    ...subjects.flatMap(subject => subject.resourceIds ?? []),
    ...scenarios.flatMap(scenario => scenario.resourceIds ?? []),
    ...processes.flatMap(process => process.resourceIds ?? []),
  ]);
  return {
    status: subjects.length ? (issues.length ? 'partial' : 'ready') : 'missing', subjects, scenarios, processes,
    resources: (manifest.resources ?? []).filter(resource => resourceIds.has(resource.id)),
    relationships: (manifest.relationships ?? []).filter(edge => ids.has(edge.from) || ids.has(edge.to)),
    bindings, issues,
  };
}

/** An immutable publication snapshot, with no DOM/runtime/process resources. Replace on update. */
export function createDesignReader(input: unknown): DesignReader {
  const validation = freeze(input === undefined || input === null
    ? {status: 'unavailable' as const} : validateDesignPublication(input));
  if (validation.status !== 'valid') {
    const refused = () => validation.status === 'unavailable' ? empty('unavailable', [issue('unavailable', 'No design publication supplied')]) : empty('invalid', validation.issues);
    return Object.freeze({validation, read: refused, readSubjects: refused});
  }

  const publication = validation.value;
  const subjects = new Set(publication.manifest.subjects.map(subject => subject.id));
  const byId = new Map<string, DesignBinding>();
  const byTarget = new Map<string, DesignBinding[]>();
  for (const binding of publication.bindings?.bindings ?? []) {
    byId.set(binding.id, binding);
    const key = targetKey(binding.target);
    const entries = byTarget.get(key) ?? [];
    entries.push(binding);
    byTarget.set(key, entries);
  }
  const fence = (scope: {projectId: string; revision: string}): DesignReadResult | undefined => {
    if (scope.projectId !== publication.manifest.projectId) return empty('mismatch', [issue('project_mismatch', 'Requested project does not match publication')]);
    if (scope.revision !== publication.manifest.revision) return empty('stale', [issue('revision_mismatch', 'Requested revision does not match publication')]);
    return undefined;
  };
  return Object.freeze({validation, readSubjects(query: DesignSubjectReadQuery): DesignReadResult {
    const parsed = validateValue(designSubjectReadQuerySchema, query);
    if (parsed.status === 'invalid') return empty('invalid', parsed.issues);
    const rejected = fence(parsed.value);
    if (rejected) return rejected;
    const ids = new Set<string>();
    const issues: DesignIssue[] = [];
    for (const id of new Set(parsed.value.subjectIds)) {
      if (subjects.has(id)) ids.add(id);
      else issues.push(issue('missing_subject', `No published design subject: ${id}`));
    }
    if (!ids.size && !issues.length) issues.push(issue('no_selection', 'No authored subjects selected'));
    return project(publication.manifest, ids, [], issues);
  }, read(query: DesignReadQuery): DesignReadResult {
    const parsed = validateValue(designReadQuerySchema, query);
    if (parsed.status === 'invalid') return empty('invalid', parsed.issues);
    const request = parsed.value;
    const {context} = request;
    const rejected = fence(context);
    if (rejected) return rejected;
    const admitted = (binding: DesignBinding) => binding.documentId === context.documentId && (binding.pageId === undefined || binding.pageId === context.pageId);
    const ids = new Set<string>();
    const matches = new Map<string, DesignBinding>();
    const issues: DesignIssue[] = [];
    for (const id of new Set(request.subjectIds)) {
      if (subjects.has(id)) ids.add(id);
      else issues.push(issue('missing_subject', `No published design subject: ${id}`));
    }
    for (const id of new Set(request.bindingIds)) {
      const binding = byId.get(id);
      if (!binding) { issues.push(issue('missing_binding', `No published binding: ${id}`)); continue; }
      if (!admitted(binding)) return empty('mismatch', [issue('binding_scope_mismatch', `Binding ${id} does not match document/page`)]);
      matches.set(binding.id, binding);
    }
    const targets = new Map((request.targets ?? []).map(target => [targetKey(target), target]));
    for (const [key, target] of targets) {
      const candidates = (byTarget.get(key) ?? []).filter(admitted);
      if (candidates.length > 1) return empty('ambiguous', [issue('ambiguous_target', `Several bindings match ${target.kind}:${target.id}`)], candidates);
      const candidate = candidates[0];
      if (candidate) matches.set(candidate.id, candidate);
      else issues.push(issue('missing_target', `No admitted binding for ${target.kind}:${target.id}`));
    }
    for (const binding of matches.values()) for (const id of binding.subjectIds) ids.add(id);
    if (!ids.size && !issues.length) issues.push(issue('no_selection', 'No explicit design subjects, bindings or targets selected'));
    return project(publication.manifest, ids, [...matches.values()], issues);
  }});
}
