import { randomBytes } from 'node:crypto';
import { access, cp, mkdir, open, readFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { createFeedback } from '@dancingai/feedback/node';
import {openManagedProjects, createServiceLayout} from '@dancingai/api/hosted/configuration';
import {projectSecretResolver} from './scripts/project-secrets.mjs';
import {
  backupSqliteRepositories, createServerServiceFoundation, createSqliteRepositories,
  migrateSqliteRepositories,
} from '@dancingai/api/inspection/node';

const identifier = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;
async function readJson(path) {
  try { return JSON.parse(await readFile(path, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return undefined; throw error; }
}
async function writePrivate(path, value) {
  const temporary = `${path}.pending`;
  const file = await open(temporary, 'w', 0o600);
  try { await file.writeFile(`${JSON.stringify(value, null, 2)}\n`); await file.sync(); }
  finally { await file.close(); }
  await rename(temporary, path);
}
async function createPrivate(path, content) {
  try {
    const file = await open(path, 'wx', 0o600);
    try { await file.writeFile(content); await file.sync(); } finally { await file.close(); }
  } catch (error) { if (error.code !== 'EEXIST') throw error; }
}
function validate(input) {
  if (!input || !identifier.test(input.id) || typeof input.name !== 'string' || !input.name.trim() || input.name.length > 128 ||
      typeof input.reviewLabel !== 'string' || !input.reviewLabel.trim() || input.reviewLabel.length > 128 ||
      !Array.isArray(input.developers) || !input.developers.length || input.developers.length > 20) throw new Error();
  const server = new URL(input.serverOrigin);
  if (server.origin !== input.serverOrigin || !(server.protocol === 'https:' ||
      (input.allowLoopbackHttp === true && server.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(server.hostname)))) throw new Error();
  const ids = new Set();
  if (input.clientOrigins !== undefined && (!Array.isArray(input.clientOrigins) || input.clientOrigins.length > 20 ||
      input.clientOrigins.some(value => !/^chrome-extension:\/\/[a-p]{32}$/.test(value)))) throw new Error();
  for (const developer of input.developers) {
    const origin = new URL(developer.origin);
    if (!identifier.test(developer.id) || `${input.id}-${developer.id}-runtime`.length > 128 || ids.has(developer.id) || typeof developer.principalId !== 'string' ||
        !developer.principalId.trim() || developer.principalId.length > 128 ||
        origin.origin !== developer.origin || !['https:', 'http:'].includes(origin.protocol)) throw new Error();
    ids.add(developer.id);
  }
}

async function writeDeveloper(directories, input, checkpoint, developer) {
  const websocketOrigin = input.serverOrigin.replace(/^http/, 'ws');
  const configuration = await readJson(join(directories.private, 'projects.json'));
  const basePath = configuration ? (configuration.basePath ?? '/').replace(/\/?$/, '/') + 'projects/' + checkpoint.projectId + '/' : '/';
  const credentials = checkpoint.credentials[developer.id];
  await writePrivate(join(directories.private, `${input.id}-${developer.id}.json`), {
    serverOrigin: input.serverOrigin, ...(configuration ? {basePath} : {}),
    runtimeServerUrl: websocketOrigin + basePath + 'runtime', clientServerUrl: websocketOrigin + basePath + 'client',
    projectId: checkpoint.projectId, reviewSessionId: checkpoint.reviewSessionId, origin: developer.origin,
    runtimeCredential: credentials.runtime, clientCredential: credentials.client,
    ...(input.allowLoopbackHttp === true ? { allowLoopbackHttp: true } : {}),
  });
}

async function openFeedbackProjects(configuration) {
  for (const project of configuration.projects) {
    await mkdir(project.workspaceRoot, { recursive: true, mode: 0o700 });
    const owner = await createFeedback({ cwd: project.workspaceRoot, workspaceRoot: project.workspaceRoot,
      configFile: false, storage: { kind: 'sqlite', database: project.database } });
    await owner.close();
  }
}

async function configureHosted(directories, input, projectId) {
  // A project owns its empty target root; no developer directory is mounted or inferred.
  const path = join(directories.private, 'hosted.json');
  const configuration = await readJson(path) ?? { publicOrigin: input.serverOrigin, projects: [] };
  if (configuration.publicOrigin !== input.serverOrigin) throw new Error();
  if (!configuration.projects.some(project => project.projectId === projectId)) {
    const directory = join(directories.data, 'feedback', projectId);
    configuration.projects.push({ projectId, database: join(directory, 'feedback.sqlite'), workspaceRoot: join(directory, 'workspace') });
  }
  await openFeedbackProjects(configuration);
  await writePrivate(path, configuration);
}

/** Finite, stopped-writer administration; authority comes only from the mounted private secret. */
export async function admin(command, inputPath, directories = { data: '/data', private: '/private' }) {
  process.umask(0o077);
  if (command === 'inspect-account-migration') {
    if (inputPath !== '--closed-copy') throw new Error('Expected a closed copy of the managed host');
    const {inspectHostedAccountMigration} = await import('@dancingai/api/hosted');
    const {publicOrigin, basePath, ...configuration} = await readJson(join(directories.private, 'projects.json'));
    const layout = createServiceLayout(publicOrigin + (basePath ?? '/'));
    if (layout.origin !== publicOrigin || (!publicOrigin.startsWith('https://') && !['localhost', '127.0.0.1', '[::1]'].includes(new URL(publicOrigin).hostname))) throw new Error('Invalid service origin');
    const report = await inspectHostedAccountMigration({dataDirectory: directories.data, configuration,
      adminPassword: process.env.DANCINGAI_ADMIN_PASSWORD,
      resolveSecret: projectSecretResolver(directories.private)});
    console.log(JSON.stringify(report));
    if (report.mode === 'blocked' || report.issues.some(issue => issue.code === 'invalid-bootstrap-password')) process.exitCode = 1;
    return;
  }
  const database = { filename: join(directories.data, 'service.sqlite') };
  await mkdir(directories.data, { recursive: true, mode: 0o700 });
  await mkdir(directories.private, { recursive: true, mode: 0o700 });
  if (command === 'configure-projects') {
    const input = await readJson(inputPath);
    const {publicOrigin, basePath, ...configuration} = input;
    const layout = createServiceLayout(publicOrigin + (basePath ?? '/'));
    if (layout.origin !== publicOrigin || (!publicOrigin.startsWith('https://') && !['localhost', '127.0.0.1', '[::1]'].includes(new URL(publicOrigin).hostname))) throw new Error('Invalid service origin');
    openManagedProjects(configuration, projectSecretResolver(directories.private));
    const previous = await readJson(join(directories.private, 'projects.json'));
    if (previous && (previous.server.id !== configuration.server.id || previous.projects.some(project => !configuration.projects.some(next => next.id === project.id))))
      throw new Error('Preserve service and project IDs; disable projects instead of removing them');
    await writePrivate(join(directories.private, 'projects.json'), input);
    console.log('Managed project configuration ready. Restart to apply it.');
    return;
  }
  if (command === 'register-native-project') {
    const project = await readJson(inputPath);
    if (project?.inspection !== true || typeof project.id !== 'string' || !identifier.test(project.id))
      throw new Error('A Native project manifest entry is required');
    const {server} = await readJson(join(directories.private, 'projects.json'));
    const operatorSecret = (await readFile(join(directories.private, 'operator.secret'), 'utf8')).trim();
    await access(database.filename);
    const native = createServerServiceFoundation({repositories: createSqliteRepositories(database), operatorSecret});
    await native.open();
    try {
      const operator = native.authenticateOperator(operatorSecret);
      await native.projects.get(await native.forProject(operator, project.id));
    } finally {await native.dispose();}
    const {registerHostedNativeProject} = await import('@dancingai/api/hosted');
    await registerHostedNativeProject({dataDirectory: directories.data, server, project,
      resolveSecret: projectSecretResolver(directories.private)});
    console.log('Native project registered. Restart the service to apply it.');
    return;
  }
  if (command === 'init') {
    await createPrivate(join(directories.private, 'operator.secret'), `${randomBytes(48).toString('base64url')}\n`);
    await createPrivate(join(directories.private, 'operations.json'), `${JSON.stringify({
      blob: { kind: 'filesystem', directory: join(directories.data, 'private-assets') },
      worker: { intervalMs: 1000, batchLimit: 20 },
    }, null, 2)}\n`);
    console.log('Private operator configuration ready; existing files preserved.');
    return;
  }
  if (command === 'migrate') {
    await migrateSqliteRepositories(database);
    const hosted = await readJson(join(directories.private, 'hosted.json'));
    if (hosted) await openFeedbackProjects(hosted);
    console.log('Explicit SQLite migration complete.');
    return;
  }
  if (command === 'backup') {
    if (!identifier.test(inputPath)) throw new Error();
    const destination = join(directories.private, 'backups', inputPath);
    await mkdir(join(directories.private, 'backups'), { recursive: true, mode: 0o700 });
    await mkdir(destination, { mode: 0o700 });
    if (await access(database.filename).then(() => true, error => {if (error.code === 'ENOENT') return false; throw error;})) await backupSqliteRepositories(database, join(destination, 'service.sqlite'));
    const accounts = join(directories.data, 'accounts.sqlite');
    if (await access(accounts).then(() => true, error => {if (error.code === 'ENOENT') return false; throw error;}))
      await backupSqliteRepositories({filename: accounts}, join(destination, 'accounts.sqlite'));
    for (const directory of ['private-assets', 'source-builds', 'projects']) {
      try { await cp(join(directories.data, directory), join(destination, directory), { recursive: true }); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
    for (const file of ['operations.json', 'projects.json']) try {await cp(join(directories.private, file), join(destination, file));}
    catch (error) {if (error.code !== 'ENOENT') throw error;}
    const hosted = await readJson(join(directories.private, 'hosted.json'));
    if (hosted) {
      // With every writer stopped, retain main files, WAL/SHM, legacy BLOBs and project bytes directories.
      await cp(join(directories.data, 'feedback'), join(destination, 'feedback'), { recursive: true });
      await cp(join(directories.private, 'hosted.json'), join(destination, 'hosted.json'));
    }
    await createPrivate(join(destination, 'complete'), 'Stopped Inspection/Feedback databases, sidecars and filesystem assets copied.\n');
    console.log('Backup complete; retain the separate private operator/developer configuration securely.');
    return;
  }
  if (command === 'inspect-project' || command === 'configure-origins') {
    const input = command === 'inspect-project' ? {projectId: inputPath} : await readJson(inputPath);
    if (!input || !/^[A-Za-z0-9_-]{1,256}$/.test(input.projectId) || command === 'configure-origins' &&
        (Object.keys(input).some(key => !['projectId', 'expectedRevision', 'mutationId', 'allowedOrigins'].includes(key)) ||
        !Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 1 ||
        typeof input.mutationId !== 'string' || !input.mutationId || input.mutationId.length > 128 || !Array.isArray(input.allowedOrigins))) throw new Error();
    const operatorSecret = (await readFile(join(directories.private, 'operator.secret'), 'utf8')).trim();
    const service = createServerServiceFoundation({repositories: createSqliteRepositories(database), operatorSecret});
    await service.open();
    try {
      const operator = service.authenticateOperator(operatorSecret);
      const current = await service.projects.get(await service.forProject(operator, input.projectId));
      let project = current;
      if (command === 'configure-origins') {
        // Forward the explicit complete policy through the native revision/mutation contract.
        project = await service.projects.setOrigins(operator, input.projectId, {expectedRevision: input.expectedRevision,
          mutationId: input.mutationId, allowedOrigins: input.allowedOrigins});
      }
      const result = {projectId: project.projectId, revision: project.revision, status: project.status, allowedOrigins: project.allowedOrigins};
      console.log(JSON.stringify(result)); // Finite nonsecret policy only; never print operator/developer configuration.
      return result;
    } finally {await service.dispose();}
  }
  const request = await readJson(inputPath);
  if (command === 'configure-portable') {
    const configuration = await readJson(join(directories.private, 'hosted.json'));
    const {createAuthenticatedFeedbackBindings} = await import('@dancingai/api/hosted/configuration');
    if (!request || Object.keys(request).some(key => !['server', 'projectId', 'space', 'allowedOrigins', 'serviceActor'].includes(key)) ||
        !request.server?.id || !request.server?.name || !request.space?.id || !request.space?.name || !request.space.directory ||
        Object.keys(request.space).some(key => !['id', 'name', 'directory', 'contextDirectory', 'existingRecords'].includes(key)) ||
        !configuration?.projects.some(project => project.projectId === request.projectId)) throw new Error();
    const {deploymentPortable} = await import('./scripts/access.mjs');
    const configured = deploymentPortable(request);
    // Validate through the same public helper using the stopped installation's public providers.
    const operatorSecret = (await readFile(join(directories.private, 'operator.secret'), 'utf8')).trim();
    const service = createServerServiceFoundation({repositories: createSqliteRepositories(database), operatorSecret});
    await service.open();
    let feedback;
    try {
      const project = await service.projects.get(await service.forProject(service.authenticateOperator(operatorSecret), request.projectId));
      if (!Array.isArray(request.allowedOrigins) || request.allowedOrigins.some(origin => !project.allowedOrigins.includes(origin))) throw new Error();
      const selected = configuration.projects.find(project => project.projectId === request.projectId);
      await access(selected.database);
      feedback = await createFeedback({cwd: selected.workspaceRoot, workspaceRoot: selected.workspaceRoot, configFile: false,
        storage: {kind: 'sqlite', database: selected.database}, maxRecords: selected.maxRecords ?? 10000});
      const bindings = createAuthenticatedFeedbackBindings({inspection: {service}, publicOrigin: configuration.publicOrigin,
        ...configured,
        ...(configured.access ? {serviceAccess: {mode: configured.access.mode, actor: configured.access.actor, authorize: async () => false}} : {}), space: {...request.space, feedback}});
      for (const binding of Object.values(bindings)) {binding.stopAdmission(); await binding.whenDrained(); await binding.dispose();}
      configuration.portable = request;
      await writePrivate(join(directories.private, 'hosted.json'), configuration);
    } finally {try {await feedback?.close();} finally {await service.dispose();}}
    console.log('Explicit portable mapping configured; original projects, credentials and data preserved.');
    return;
  }
  const rotation = command === 'rotate' ? request : undefined;
  if (rotation && (!identifier.test(rotation.id) || !identifier.test(rotation.developerId) || !identifier.test(rotation.rotationId))) throw new Error();
  const retained = rotation ? await readJson(join(directories.private, `${rotation.id}.bootstrap.json`)) : undefined;
  const input = rotation ? retained?.input : request;
  validate(input); // Entire host selection checked before the first mutation.
  const hosted = await readJson(join(directories.private, 'hosted.json'));
  if (hosted && hosted.publicOrigin !== input.serverOrigin) throw new Error();
  const checkpointPath = join(directories.private, `${input.id}.bootstrap.json`);
  const checkpoint = retained ?? await readJson(checkpointPath) ?? { input, credentials: {} };
  if (JSON.stringify(checkpoint.input) !== JSON.stringify(input)) throw new Error();
  const operatorSecret = (await readFile(join(directories.private, 'operator.secret'), 'utf8')).trim();
  const service = createServerServiceFoundation({ repositories: createSqliteRepositories(database), operatorSecret });
  await service.open();
  try {
    const operator = service.authenticateOperator(operatorSecret);
    if (rotation) {
      const developer = input.developers.find(item => item.id === rotation.developerId);
      if (!developer) throw new Error();
      const owner = await service.forProject(operator, checkpoint.projectId);
      const rotations = (checkpoint.rotations ??= {})[developer.id] ??= {};
      checkpoint.credentials[developer.id] ??= {};
      const existing = await service.auth.listCredentials(owner);
      for (const role of ['runtime', 'client']) {
        if (rotations[role] === rotation.rotationId) continue;
        const credential = existing.find(item => item.principalId === developer.principalId && item.label === `${developer.id} ${role}`);
        const issuanceId = `${rotation.rotationId}-${role}`;
        const issued = credential
          ? await service.auth.rotateCredential(owner, credential.id, credential.revision, issuanceId)
          : await service.auth.createCredential(owner, { principalId: developer.principalId,
              label: `${developer.id} ${role}`, preset: role === 'runtime' ? 'runtime' : 'editor', issuanceId });
        if (issued.status !== 'issued') throw new Error();
        checkpoint.credentials[developer.id][role] = issued.token;
        rotations[role] = rotation.rotationId;
        await writePrivate(checkpointPath, checkpoint);
      }
      await writeDeveloper(directories, input, checkpoint, developer);
      console.log('Explicit developer credential rotation complete; distribute the private file and restart that broker.');
      return;
    }
    const project = await service.projects.create(operator, {
      name: input.name, allowedOrigins: [...new Set([...input.developers.map(item => item.origin), ...input.clientOrigins ?? []])], mutationId: `${input.id}-project`,
    });
    const owner = await service.forProject(operator, project.id);
    const review = await service.reviews.create(owner, { label: input.reviewLabel, mutationId: `${input.id}-review` });
    checkpoint.projectId = project.id;
    checkpoint.reviewSessionId = review.id;
    await writePrivate(checkpointPath, checkpoint);
    for (const developer of input.developers) {
      const credentials = checkpoint.credentials[developer.id] ??= {};
      for (const [role, preset] of [['runtime', 'runtime'], ['client', 'editor']]) {
        if (credentials[role]) {
          const context = await service.authenticate(credentials[role]);
          if (context.projectId !== project.id) throw new Error();
          continue;
        }
        const issued = await service.auth.createCredential(owner, {
          principalId: developer.principalId, label: `${developer.id} ${role}`, preset,
          issuanceId: `${input.id}-${developer.id}-${role}`,
        });
        // A replay cannot recover the original bearer. Never rotate/reissue implicitly.
        if (issued.status !== 'issued') throw new Error();
        credentials[role] = issued.token;
        await writePrivate(checkpointPath, checkpoint);
      }
      await writeDeveloper(directories, input, checkpoint, developer);
    }
    await configureHosted(directories, input, project.id);
    console.log('Project, Review, Feedback store and private developer files ready. No credentials printed.');
  } finally { await service.dispose(); }
}
