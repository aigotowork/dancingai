import {access, mkdir, readFile} from 'node:fs/promises';
import {join, isAbsolute} from 'node:path';
import {bundledWorkbenchDirectory} from '@dancingai/api/workbench/assets';
import {createJsonLogger, safeErrorContext} from '@dancingai/api/hosted/logging';
import {createFilesystemFeedbackBytes} from './scripts/feedback-bytes.mjs';
import {projectSecretResolver} from './scripts/project-secrets.mjs';

process.umask(0o077);
const command = process.argv[2] ?? 'serve';
const directories = {data: process.env.INSPECTION_CENTRAL_DATA ?? '/data', private: process.env.INSPECTION_CENTRAL_PRIVATE ?? '/private'};
const log = createJsonLogger({component: 'inspection-central'});
const started = performance.now();
let stage = 'configuration';
const startup = value => {stage = value; log({level: 'info', event: 'central.startup', stage});};
const administration = ['configure-projects', 'inspect-account-migration', 'init', 'migrate', 'bootstrap', 'register-native-project', 'rotate', 'backup', 'inspect-project', 'configure-origins'];
const readPrivate = async name => JSON.parse(await readFile(join(directories.private, name), 'utf8'));
try {
  if (!isAbsolute(directories.data) || !isAbsolute(directories.private)) throw new Error();
  if (command === 'health') {
    const {publicOrigin, basePath} = await readPrivate('projects.json');
    await (await import('./scripts/health.mjs')).checkHealth(publicOrigin, 8822, basePath);
  } else if (command === 'serve') {
    startup('provider-imports');
    const { createHostedApi } = await import('@dancingai/api/hosted');
    const { createSqliteRepositories, createFilesystemBlobStore } = await import('@dancingai/api/inspection/node');
    startup('private-configuration');
    const {publicOrigin, basePath, ...settings} = await readPrivate('projects.json');
    const adminPassword = process.env.DANCINGAI_ADMIN_PASSWORD;
    const exists = path => access(path).then(() => true, error => {if (error.code === 'ENOENT') return false; throw error;});
    const accountsDatabaseExists = await exists(join(directories.data, 'accounts.sqlite'));
    const nativeDatabase = join(directories.data, 'service.sqlite');
    let inspection;
    // Managed project policy comes from the account registry after adoption; Native
    // still requires its own local operator configuration and independent database.
    const manifestNeedsNative = settings.projects?.some(project => project.inspection && project.status !== 'disabled');
    if (manifestNeedsNative || (accountsDatabaseExists || adminPassword !== undefined) && await exists(nativeDatabase)) {
      const operatorSecret = (await readFile(join(directories.private, 'operator.secret'), 'utf8')).trim();
      const operations = await readPrivate('operations.json');
      if (!operations || Object.keys(operations).some(key => !['blob', 'worker', 'retention'].includes(key)) ||
          operations.blob?.kind !== 'filesystem' || operations.blob.directory !== join(directories.data, 'private-assets')) throw new Error();
      await access(nativeDatabase);
      inspection = {mode: 'hosted', profile: 'durable-v1', foundation: {operatorSecret,
        repositories: createSqliteRepositories({ filename: nativeDatabase }),
        operations: { blobStore: createFilesystemBlobStore({ directory: operations.blob.directory }),
          worker: operations.worker ?? { intervalMs: 1000 },
          ...(operations.retention === undefined ? {} : { retention: operations.retention }) },
      }};
    }
    await mkdir(directories.data, {recursive: true, mode: 0o700});
    startup('hosted-api');
    const server = await createHostedApi({logger: log, host: process.env.INSPECTION_CENTRAL_HOST ?? '0.0.0.0', port: 8822, publicOrigin, basePath,
      managed: {configuration: settings, dataDirectory: directories.data, resolveSecret: projectSecretResolver(directories.private),
        adminPassword, projectTokenKey: process.env.DANCINGAI_PROJECT_TOKEN_KEY},
      feedbackBytes: storageId => createFilesystemFeedbackBytes(directories.data, storageId, 'projects'),
      workbench: {directory: bundledWorkbenchDirectory()}, ...(inspection ? {inspection} : {}),
    });
    log({level: 'info', event: 'central.ready', stage: 'ready', durationMs: Math.round((performance.now() - started) * 1000) / 1000});
    let closing;
    const close = signal => closing ??= (async () => {
      log({level: 'info', event: 'central.signal', reason: signal});
      try {await server.close();} catch (error) {
        log({level: 'error', event: 'central.shutdown_failed', stage: 'shutdown', ...safeErrorContext(error)});
        process.exitCode = 1;
      }
    })();
    process.once('SIGTERM', () => close('SIGTERM'));
    process.once('SIGINT', () => close('SIGINT'));
  } else if (command === 'inspect-account-migration' && process.argv.length === 4 && process.argv[3] === '--help') {
    console.log('Usage: node run.mjs inspect-account-migration --closed-copy\nInspect selected private configuration and closed data. Reports project identity and policy; never imports.');
  } else if (administration.includes(command)) {
    if (command === 'inspect-account-migration' && (process.argv.length !== 4 || process.argv[3] !== '--closed-copy'))
      throw new Error('Usage: node run.mjs inspect-account-migration --closed-copy');
    await (await import('./admin.mjs')).admin(command, process.argv[3], directories);
  } else if (command === 'smoke') {
    await (await import('./smoke.mjs')).smoke();
  } else throw new Error();
} catch (error) {
  log({level: 'error', event: 'central.failed', stage,
    command: ['serve', 'health', 'smoke', ...administration].includes(command) ? command : 'unknown',
    durationMs: Math.round((performance.now() - started) * 1000) / 1000, ...safeErrorContext(error)});
  process.exitCode = 1;
}
