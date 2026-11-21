import {expect, it} from 'vitest';
import {ComponentDebugBus} from '../../../../src/runtime/core/index.js';

it('uses a single common Annotation authority for live Issue commands and drops it with Runtime retention', async () => {
  const bus = new ComponentDebugBus({appName: 'common-annotation', projectId: 'project', sessionId: 'runtime'});
  const created = await bus.createIssue({clientMutationId: 'first', annotation: {content: 'Original opinion', severity: 'bug'}, evidence: {timeline: false}});
  if (created.status !== 'created') throw new Error('Expected capture');
  const original = bus.getAnnotation(created.issue.id)!;
  expect(original.annotation.address).toBe(created.issue.id);
  expect(original.annotation.content).toBe('Original opinion');
  expect(original.annotation.metadata.status).toBe('open');
  expect(original.context).not.toHaveProperty('resolution');
  expect(original.resources.find(resource => resource.address === original.annotation.metadata.target.ref)?.metadata.source?.kind).toBe('inspection-target');
  expect(original.resources.some(resource => resource.metadata.source?.kind === 'inspection-context')).toBe(true);
  const closed = bus.resolveIssue(created.issue.id, {expectedVersion: 0, note: 'Checked original', resolvedBy: 'Reviewer'});
  expect(closed).toMatchObject({status: 'resolved', issue: {version: 1, resolved: true}});
  expect(bus.getAnnotation(created.issue.id)?.annotation.metadata.status).toBe('resolved');
  expect(bus.resolveIssue(created.issue.id, {expectedVersion: 0})).toMatchObject({status: 'error', error: {code: 'stale-resolution'}});
  bus.reopenIssue(created.issue.id, {expectedVersion: 1});
  const reopened = bus.getAnnotation(created.issue.id)!;
  expect(reopened.responses).toHaveLength(2);
  expect(reopened.responses[0]?.metadata.handling).toMatchObject({basis: {revision: 0, annotation: {content: 'Original opinion'}}});
  expect(reopened.context).toEqual(original.context);
  reopened.annotation.content = 'Changed by reader';
  expect(bus.getIssue(created.issue.id)?.annotation?.content).toBe('Original opinion');
  bus.setSession('next-runtime');
  expect(bus.getAnnotation(created.issue.id)).toBeUndefined();
  bus.dispose();
});

it('uses shared native report/confirm guards and keeps addressed as an exact common status', async () => {
  const bus = new ComponentDebugBus({appName: 'native-handling', projectId: 'project', sessionId: 'runtime'});
  const created = await bus.createIssue({clientMutationId: 'native', annotation: {content: 'Review processing', severity: 'question'}});
  if (created.status !== 'created') throw new Error('Expected capture');
  expect(bus.handleAnnotation(created.issue.id, {action: 'confirm', expectedRevision: 0, processingBasis: true})).toMatchObject({status: 'conflict'});
  expect(bus.handleAnnotation(created.issue.id, {action: 'report', expectedRevision: 0, note: 'Implemented'})).toMatchObject({status: 'updated', value: {revision: 1, annotation: {metadata: {status: 'addressed'}}}});
  expect(bus.getIssue(created.issue.id)?.resolution.status).toBe('open');
  expect(bus.handleAnnotation(created.issue.id, {action: 'confirm', expectedRevision: 1})).toMatchObject({status: 'conflict'});
  expect(bus.handleAnnotation(created.issue.id, {action: 'confirm', expectedRevision: 0, processingBasis: true})).toMatchObject({status: 'conflict'});
  expect(bus.handleAnnotation(created.issue.id, {action: 'confirm', expectedRevision: 1, processingBasis: true, note: 'Reviewed'})).toMatchObject({status: 'updated', value: {revision: 2, annotation: {metadata: {status: 'resolved'}}}});
  expect(bus.getIssue(created.issue.id)?.resolution.status).toBe('resolved');
  expect(bus.getAnnotation(created.issue.id)?.responses).toHaveLength(2);
  bus.dispose();
});
