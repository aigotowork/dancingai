/** @aiPurpose Private development instance of the same hosted service used by Central. */
import {createHash, randomBytes} from 'node:crypto';
import {access, mkdir, readFile, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {createServerServiceFoundation, createSqliteRepositories, migrateSqliteRepositories} from '@dancingai/api/inspection/node';
import {createHostedApi} from '@dancingai/api/hosted';
import {bundledWorkbenchDirectory} from '@dancingai/api/workbench/assets';
import {createFeedback} from '@dancingai/feedback/node';

export async function startDevelopment({host = '127.0.0.1', accessMode = 'token', directory = resolve('.local/development'), port = 8822, readingPort = 5432, workbenchPort = 6296, origin = `http://127.0.0.1:${port}`, pageOrigin = `http://127.0.0.1:${readingPort}`, workbenchOrigin = `http://127.0.0.1:${workbenchPort}`} = {}) {
  await mkdir(directory, {recursive: true, mode: 0o700});
  const filename = join(directory, 'inspection.sqlite'), stateFile = join(directory, 'private.json');
  const origins = [origin, pageOrigin, workbenchOrigin];
  let state;
  try {state = JSON.parse(await readFile(stateFile, 'utf8'));}
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    let exists = false;
    try {await access(filename); exists = true;} catch (error) {if (error.code !== 'ENOENT') throw error;}
    if (exists) throw new Error('Development database exists without its private bootstrap receipt; restore private.json or select a new DANCINGAI_DATA directory.');
    const secret = randomBytes(48).toString('base64url');
    await migrateSqliteRepositories({filename});
    const seed = createServerServiceFoundation({repositories: createSqliteRepositories({filename}), operatorSecret: secret});
    try {
      await seed.open();
      const operator = seed.authenticateOperator(secret);
      const project = await seed.projects.create(operator, {name: 'DancingAI development', mutationId: 'development-project', allowedOrigins: origins});
      const owner = await seed.forProject(operator, project.id);
      const review = await seed.reviews.create(owner, {label: 'Development review', mutationId: 'development-review'});
      const runtime = await seed.auth.createCredential(owner, {principalId: 'development-runtime', preset: 'runtime', issuanceId: 'development-runtime'});
      const editor = await seed.auth.createCredential(owner, {principalId: 'development-editor', preset: 'editor', issuanceId: 'development-editor'});
      state = {secret, projectId: project.id, reviewSessionId: review.id, runtimeCredential: runtime.token, clientCredential: editor.token, origins};
      await writeFile(stateFile, JSON.stringify(state, null, 2) + '\n', {mode: 0o600, flag: 'wx'});
    } finally {await seed.dispose();}
  }
  if (JSON.stringify(state.origins) !== JSON.stringify(origins)) {
    if (accessMode !== 'lan' || process.env.DANCINGAI_DEV_ADOPT_ORIGINS !== '1') throw new Error('Development origins changed; set DANCINGAI_DEV_ADOPT_ORIGINS=1 for an explicit LAN origin migration on a backed-up instance.');
    const seed = createServerServiceFoundation({repositories: createSqliteRepositories({filename}), operatorSecret: state.secret});
    try {
      await seed.open(); const operator = seed.authenticateOperator(state.secret), owner = await seed.forProject(operator, state.projectId);
      const project = await seed.projects.get(owner);
      await seed.projects.setOrigins(operator, state.projectId, {expectedRevision: project.revision, allowedOrigins: [...new Set([...project.allowedOrigins, ...origins])], mutationId: 'development-origins-' + createHash('sha256').update(origins.join('|')).digest('hex')});
      state = {...state, origins}; await writeFile(stateFile, JSON.stringify(state, null, 2) + '\n', {mode: 0o600});
    } finally {await seed.dispose();}
  }
  const workspaceRoot = join(directory, 'workspace'), database = join(directory, 'feedback.sqlite');
  await mkdir(workspaceRoot, {recursive: true});
  const feedback = await createFeedback({cwd: workspaceRoot, workspaceRoot, configFile: false, storage: {kind: 'sqlite', database}});
  await feedback.close();
  const configuration = join(directory, 'reading-room.private.json');
  const lanConnection = {origin: pageOrigin, projectId: state.projectId, appName: 'Reading Room', runtimeUrl: origin.replace(/^http/, 'ws') + '/runtime', inspectionClientUrl: origin.replace(/^http/, 'ws') + '/client', reviewPageHostEntry: '/src/inspection-page-host.mjs', screenshotProviderEntry: '/src/inspection-screenshot.ts'};
  if (accessMode !== 'lan') {
  await writeFile(configuration, JSON.stringify({serverOrigin: origin, runtimeServerUrl: origin.replace(/^http/, 'ws') + '/runtime', clientServerUrl: origin.replace(/^http/, 'ws') + '/client', projectId: state.projectId, reviewSessionId: state.reviewSessionId, origin: pageOrigin, runtimeCredential: state.runtimeCredential, clientCredential: state.clientCredential, allowLoopbackHttp: origin.startsWith('http:')}, null, 2) + '\n', {mode: 0o600});
  }
  const server = await createHostedApi({host, port, publicOrigin: origin, developmentLan: accessMode === 'lan',
    inspection: {mode: 'hosted', profile: 'durable-v1', foundation: {repositories: createSqliteRepositories({filename}), operatorSecret: state.secret}},
    projects: [{projectId: state.projectId, database, workspaceRoot}], workbench: {directory: bundledWorkbenchDirectory()},
    portable: {server: {id: 'dancingai-development', name: 'DancingAI development'}, projectId: state.projectId,
      space: {id: 'development', name: 'Development', directory: 'annotations', contextDirectory: 'contexts', existingRecords: {access: 'read-write'}}, allowedOrigins: origins,
      access: {mode: 'public', actor: {id: 'service:development'}}},
  });
  return {server, configuration, origin, pageOrigin, stateFile, lanConnection};
}
