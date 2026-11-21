/** @aiPurpose Expose the same dedicated private-network service to any Node host without owning a listener. */
import {randomUUID} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createInspectionServiceBinding} from './service.mjs';

/** @aiPurpose Create HTTP/upgrade handlers for a dedicated public local workspace. @aiUsage Call before listening, dispatch complete URLs before body parsers, and await close during host shutdown. */
export async function createDancingAI(options) {
  const dataDirectory = resolve(options.dataDirectory ?? '.local/dancingai');
  const projectId = options.projectId ?? 'local', name = options.name ?? 'DancingAI';
  await mkdir(dataDirectory, {recursive: true});
  return createInspectionServiceBinding({
    mount: {publicOrigin: options.publicOrigin, basePath: options.basePath ?? '/dancingai/'},
    server: {id: projectId, name},
    projectId,
    // Local Feedback files stay authoritative. A fresh query index avoids reusing
    // persisted relation plans from another development build of the same workspace.
    feedback: {kind: 'owned', input: {cwd: dataDirectory, workspaceRoot: dataDirectory, configFile: false, storage: {kind: 'files'},
      query: {index: 'memory', sourceCache: 'off'}},
      space: {id: projectId, name, directory: 'annotations', contextDirectory: 'contexts'}},
    inspection: {kind: 'local', projectId, feedbackExport: {fields: ['identity', 'state', 'source']}},
    allowedOrigins: options.allowedOrigins ?? [],
    ...(options.sourceDirectory ? {sourceFiles: {instanceId: randomUUID(), sources: [{id: 'project', directory: resolve(options.sourceDirectory), writable: false}]}} : {}),
    ...(options.sourceBuildToken ? {sourceBuilds: {projectId, directory: resolve(dataDirectory, 'source-builds'), publishToken: options.sourceBuildToken}} : {}),
    access: {mode: 'public', async authenticate() {return {id: `service:${projectId}`};},
      async authorize(_request, _principal, spaceId) {
        return spaceId === projectId ? {read: true, create: true, reply: true, setStatus: true,
          observation: {population: 'owner', generation: 'dedicated-public/1'}} : undefined;
      }},
  });
}
