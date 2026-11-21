import { z } from 'zod';

// Marker-compatible author-owned tokens. Revision is opaque and can contain spaces.
const token = z.string().min(1).max(512).regex(/^\S+$/);
const prose = z.string().min(1).max(100_000).refine(value => value.trim().length > 0, 'Must contain text');
const ids = z.array(token).min(1);
const extensionKey = z.string().regex(/^[a-zA-Z0-9_-]+(?:[.:/][a-zA-Z0-9_.:/-]+)+$/);
const extensions = z.record(extensionKey, z.json());
export const designResourceUrlSchema = z.string().min(1).max(8192).regex(
  /^(?:[hH][tT][tT][pP][sS]?:\/\/|(?!(?:[a-zA-Z][a-zA-Z0-9+.-]*):))[^\s\u0000-\u001f\u007f]+$/,
  'Use a relative or HTTP(S) URL without whitespace',
).refine(value => {
  try { return ['http:', 'https:'].includes(new URL(value, 'https://design.invalid/').protocol); }
  catch { return false; }
}, 'Invalid resource URL');

export const designSubjectSchema = z.strictObject({
  id: token, kind: z.enum(['site', 'page', 'region', 'component']), title: prose,
  summary: prose.optional(), rationale: prose.optional(), resourceIds: ids.optional(),
  scenarioIds: ids.optional(), processIds: ids.optional(), extensions: extensions.optional(),
});
export const designResourceSchema = z.strictObject({
  id: token, kind: z.enum(['document', 'diagram', 'prototype', 'source']), title: prose,
  url: designResourceUrlSchema,
});
export const designScenarioSchema = z.strictObject({
  id: token, title: prose, subjectIds: ids, given: z.array(prose).min(1),
  when: z.array(prose).min(1), then: z.array(prose).min(1), resourceIds: ids.optional(),
});
export const designProcessStepSchema = z.strictObject({
  id: token, title: prose, subjectIds: ids.optional(), scenarioId: token.optional(),
  nextStepIds: ids.optional(), outcome: prose.optional(),
});
export const designProcessSchema = z.strictObject({
  id: token, title: prose, subjectIds: ids, entryStepIds: ids,
  steps: z.array(designProcessStepSchema).min(1), resourceIds: ids.optional(),
});
export const designRelationshipSchema = z.strictObject({
  id: token, from: token, to: token,
  kind: z.enum(['contains', 'uses', 'realizes', 'depends-on', 'related-to']),
  explanation: prose.optional(),
});
export const designTargetSchema = z.strictObject({
  kind: z.enum(['page', 'region', 'definition', 'use-site', 'instance']), id: token,
});
export const designBindingSchema = z.strictObject({
  id: token, documentId: token, pageId: token.optional(), target: designTargetSchema, subjectIds: ids,
});

function unique<T extends {id: string}>(items: T[], path: (string | number)[], ctx: z.RefinementCtx): Set<string> {
  const seen = new Set<string>();
  items.forEach((item, index) => {
    if (seen.has(item.id)) ctx.addIssue({ code: 'custom', path: [...path, index, 'id'], message: `Duplicate ID: ${item.id}` });
    seen.add(item.id);
  });
  return seen;
}
function refs(values: string[] | undefined, known: Set<string>, path: (string | number)[], ctx: z.RefinementCtx): void {
  const seen = new Set<string>();
  values?.forEach((value, index) => {
    if (!known.has(value)) ctx.addIssue({ code: 'custom', path: [...path, index], message: `Unknown reference: ${value}` });
    if (seen.has(value)) ctx.addIssue({ code: 'custom', path: [...path, index], message: `Duplicate reference: ${value}` });
    seen.add(value);
  });
}
function ref(value: string, known: Set<string>, path: (string | number)[], ctx: z.RefinementCtx): void {
  if (!known.has(value)) ctx.addIssue({code: 'custom', path, message: `Unknown reference: ${value}`});
}
export const designManifestSchema = z.strictObject({
  schemaVersion: z.literal(1), projectId: token, revision: prose,
  subjects: z.array(designSubjectSchema).min(1), resources: z.array(designResourceSchema).optional(),
  scenarios: z.array(designScenarioSchema).optional(), processes: z.array(designProcessSchema).optional(),
  relationships: z.array(designRelationshipSchema).optional(), extensions: extensions.optional(),
}).superRefine((manifest, ctx) => {
  const subjects = unique(manifest.subjects, ['subjects'], ctx);
  const resources = unique(manifest.resources ?? [], ['resources'], ctx);
  const scenarios = unique(manifest.scenarios ?? [], ['scenarios'], ctx);
  const processes = unique(manifest.processes ?? [], ['processes'], ctx);
  unique(manifest.relationships ?? [], ['relationships'], ctx);
  manifest.subjects.forEach((subject, i) => {
    refs(subject.resourceIds, resources, ['subjects', i, 'resourceIds'], ctx);
    refs(subject.scenarioIds, scenarios, ['subjects', i, 'scenarioIds'], ctx);
    refs(subject.processIds, processes, ['subjects', i, 'processIds'], ctx);
  });
  manifest.scenarios?.forEach((scenario, i) => {
    refs(scenario.subjectIds, subjects, ['scenarios', i, 'subjectIds'], ctx);
    refs(scenario.resourceIds, resources, ['scenarios', i, 'resourceIds'], ctx);
  });
  manifest.processes?.forEach((process, i) => {
    refs(process.subjectIds, subjects, ['processes', i, 'subjectIds'], ctx);
    refs(process.resourceIds, resources, ['processes', i, 'resourceIds'], ctx);
    const steps = unique(process.steps, ['processes', i, 'steps'], ctx);
    refs(process.entryStepIds, steps, ['processes', i, 'entryStepIds'], ctx);
    process.steps.forEach((step, j) => {
      const path = ['processes', i, 'steps', j];
      refs(step.subjectIds, subjects, [...path, 'subjectIds'], ctx);
      if (step.scenarioId) ref(step.scenarioId, scenarios, [...path, 'scenarioId'], ctx);
      refs(step.nextStepIds, steps, [...path, 'nextStepIds'], ctx);
    });
  });
  manifest.relationships?.forEach((edge, i) => {
    ref(edge.from, subjects, ['relationships', i, 'from'], ctx);
    ref(edge.to, subjects, ['relationships', i, 'to'], ctx);
  });
});
export const designBindingIndexSchema = z.strictObject({
  schemaVersion: z.literal(1), projectId: token, revision: prose,
  bindings: z.array(designBindingSchema), extensions: extensions.optional(),
}).superRefine((index, ctx) => {
  unique(index.bindings, ['bindings'], ctx);
  index.bindings.forEach((binding, i) => {
    if (new Set(binding.subjectIds).size !== binding.subjectIds.length)
      ctx.addIssue({ code: 'custom', path: ['bindings', i, 'subjectIds'], message: 'Duplicate subject reference' });
  });
});
export const designPublicationSchema = z.strictObject({
  manifest: designManifestSchema, bindings: designBindingIndexSchema.optional(),
}).superRefine((publication, ctx) => {
  const {manifest, bindings} = publication;
  if (!bindings) return;
  for (const key of ['projectId', 'revision'] as const) {
    if (bindings[key] !== manifest[key]) ctx.addIssue({code: 'custom', path: ['bindings', key], message: `Binding ${key} must equal manifest ${key}`});
  }
  const subjects = new Set(manifest.subjects.map(subject => subject.id));
  bindings.bindings.forEach((binding, i) => refs(binding.subjectIds, subjects, ['bindings', 'bindings', i, 'subjectIds'], ctx));
});
export const designDocumentContextSchema = z.strictObject({
  projectId: token, revision: prose, documentId: token, pageId: token.optional(),
});
export const designReadQuerySchema = z.strictObject({
  context: designDocumentContextSchema, subjectIds: z.array(token).optional(),
  bindingIds: z.array(token).optional(), targets: z.array(designTargetSchema).optional(),
});
export const designSubjectReadQuerySchema = z.strictObject({
  projectId: token, revision: prose, subjectIds: z.array(token),
});
export const designSourceMapReferenceSchema = z.strictObject({
  schemaVersion: z.literal(1), projectId: token, revision: prose, publicationUrl: designResourceUrlSchema,
});
export const designManifestJsonSchema = z.toJSONSchema(designManifestSchema, {target: 'draft-2020-12'});
export const designBindingIndexJsonSchema = z.toJSONSchema(designBindingIndexSchema, {target: 'draft-2020-12'});
export const designPublicationJsonSchema = z.toJSONSchema(designPublicationSchema, {target: 'draft-2020-12'});
