import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, realpath, rm, symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createCurrentFeedbackBinding} from '@dancingai/api/current-feedback';
import {openCurrentFeedbackClient} from '@dancingai/api/current-feedback/client';
import {createLocalFeedbackApplication} from '@dancingai/api/local-feedback/node';
import {openLocalFeedbackClient} from '@dancingai/api/local-feedback';
import {createFeedback} from '@dancingai/feedback/node';

test('original Project-bound address locates the same physical record through configured native root and an explicit fresh grant', async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'ifx-api-migration-'))), child = join(root, 'child');
  await mkdir(child);
  const feedback = await createFeedback({storage: {kind: 'files'}, cwd: child, workspaceRoot: child, configFile: false});
  const saved = await feedback.createAnnotation({directory: '.', draft: {metadata: {schema: 'feedback-annotation', status: 'open', target: {kind: 'directory', ref: '.'}}, content: 'Original child-root feedback'}});
  assert.equal(saved.ok, true);
  let permitted = true, local;
  const host = await createLocalFeedbackApplication({roots: [{directory: root, feedback: {configFile: false, scan: {include: ['child'], exclude: ['child/private']}}}],
    currentFeedback(scope) {
      local = scope.directoryFeedback;
      return createCurrentFeedbackBinding({feedback, projectId: 'original-project', instanceId: 'project-generation', projectRoot: child,
        origin: scope.origin, writable: true, admit: async () => permitted, directoryFeedback: scope.directoryFeedback, dispose: () => feedback.close()});
    }});
  t.after(async () => {await host.close(); await host.whenClosed(); await feedback.close(); await rm(root, {recursive: true, force: true});});
  const origin = await host.start(), old = await openCurrentFeedbackClient({origin, projectId: 'original-project', instanceId: 'project-generation'});
  const location = await old.locate({address: saved.value.address});
  assert.equal(location.state, 'available', JSON.stringify(location));
  assert.deepEqual(location.original, {projectId: 'original-project', instanceId: 'project-generation', address: saved.value.address});
  assert.equal(location.location.workspace, root); assert.equal(location.location.directory, 'child');
  assert.equal(location.location.address, 'child/' + saved.value.address);
  const connection = await openLocalFeedbackClient({origin: location.location.origin, clientOrigin: origin});
  assert.equal(connection.session.instanceId, location.location.instanceId);
  assert.equal(connection.session.roots.find(value => value.rootId === location.location.rootId).workspace, location.location.workspace);
  const next = await connection.bind({rootId: location.location.rootId, directory: location.location.directory});
  const actual = await next.read({address: location.location.address});
  assert.equal(actual.items[0].record.content, 'Original child-root feedback');
  const result = await next.reply({requestId: 'new-explicit-intent', address: location.location.address, content: 'New directory action'});
  assert.equal(result.state, 'saved');
  assert.equal((await old.responses({address: saved.value.address})).items[0].read.record.content, 'New directory action');
  const denied = await old.locate({address: 'private/item.yaml'});
  assert.equal(denied.state, 'unavailable'); assert.equal(denied.reason, 'not-admitted'); assert.equal('location' in denied, false);
  assert.equal(await local.locateCurrent({origin: 'https://unconfigured.invalid', workspace: child, address: saved.value.address}), undefined);
  await symlink(tmpdir(), join(child, 'outside'));
  assert.equal(await local.locateCurrent({origin, workspace: child, address: 'outside/item.yaml'}), undefined);
  permitted = false;
  await assert.rejects(old.locate({address: saved.value.address}), error => error.outcome === 'not-admitted');
  await host.close();
  assert.equal(await local.locateCurrent({origin, workspace: child, address: saved.value.address}), undefined);
});

test('Project-bound providers without a configured native mapping reveal no filesystem root', async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'ifx-api-unmapped-')));
  const feedback = await createFeedback({storage: {kind: 'files'}, cwd: root, workspaceRoot: root, configFile: false});
  const host = await createLocalFeedbackApplication({roots: [{directory: root, feedback: {configFile: false}}],
    currentFeedback: scope => createCurrentFeedbackBinding({feedback, projectId: 'p', instanceId: 'i', projectRoot: root, origin: scope.origin, writable: true,
      admit: async () => true, dispose: () => feedback.close()})});
  t.after(async () => {await host.close(); await host.whenClosed(); await feedback.close(); await rm(root, {recursive: true, force: true});});
  const origin = await host.start(), client = await openCurrentFeedbackClient({origin, projectId: 'p', instanceId: 'i'});
  assert.deepEqual(await client.locate({address: 'original.yaml'}), {state: 'unavailable', original: {projectId: 'p', instanceId: 'i', address: 'original.yaml'}, reason: 'not-configured'});
});
