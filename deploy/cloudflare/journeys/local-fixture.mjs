import assert from 'node:assert/strict';
import {randomBytes, randomUUID} from 'node:crypto';
import {execFileSync, spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';

const root = fileURLToPath(new URL('../', import.meta.url));
const wrangler = join(dirname(createRequire(import.meta.url).resolve('wrangler/package.json')), 'bin/wrangler.js');

async function getPort() {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const {port} = server.address();
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  return port;
}

export async function withLocalFixture(candidate, run, {seedDefault = true} = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'dancingai-release-journey-'));
  const cleanEnv = {PATH: process.env.PATH, NODE_ENV: 'production', CI: 'true', WRANGLER_SEND_METRICS: 'false',
    TMPDIR: directory, XDG_CONFIG_HOME: join(directory, 'config'), XDG_CACHE_HOME: join(directory, 'cache'),
    CHOKIDAR_USEPOLLING: process.env.CHOKIDAR_USEPOLLING ?? 'true',
    ...(process.env.CHOKIDAR_INTERVAL ? {CHOKIDAR_INTERVAL: process.env.CHOKIDAR_INTERVAL} : {}),
  };
  const port = await getPort(), origin = 'http://127.0.0.1:' + port, baseURL = origin + '/';
  const defaultProjectId = 'release-fixture', defaultEndpoint = baseURL + 'projects/' + defaultProjectId + '/';
  const admin = {username: 'admin', password: 'fixture-' + randomUUID()};
  const tokens = {submit: randomUUID(), manage: randomUUID()}, tokenKey = randomBytes(32).toString('hex');
  const projects = {server: {id: 'release-fixture', name: 'Release journey fixture'}, projects: seedDefault ? [{
    id: defaultProjectId, name: 'Release journey default', credentials: {submit: 'RELEASE_FIXTURE_SUBMIT', manage: 'RELEASE_FIXTURE_MANAGE'},
  }] : []};
  const config = join(directory, 'wrangler.toml'), state = join(directory, 'state'), secrets = join(directory, 'fixture.env');
  let child, closed, log = '';
  try {
    const source = await readFile(join(root, 'wrangler.toml'), 'utf8');
    await writeFile(config, source.replace('main = "worker.ts"', 'main = ' + JSON.stringify(candidate.workerEntry))
      .replace('directory = "./dist/assets"', 'directory = ' + JSON.stringify(candidate.assetsDir))
      .replace('migrations_dir = "migrations"', 'migrations_dir = ' + JSON.stringify(join(root, 'migrations'))));
    await writeFile(secrets, [
      'DANCINGAI_ADMIN_PASSWORD=' + admin.password,
      'DANCINGAI_PROJECT_TOKEN_KEY=' + tokenKey,
      'RELEASE_FIXTURE_SUBMIT=' + tokens.submit, 'RELEASE_FIXTURE_MANAGE=' + tokens.manage, '',
    ].join('\n'), {mode: 0o600});
    execFileSync(process.execPath, [wrangler, 'd1', 'migrations', 'apply', 'FEEDBACK_DB',
      '--local', '--persist-to', state, '--config', config], {env: cleanEnv, timeout: 90000});
    child = spawn(process.execPath, [wrangler, 'dev', '--local', '--no-bundle', '--config', config,
      '--port', String(port), '--inspector-port', '0', '--persist-to', state, '--env-file', secrets,
      '--var', 'PUBLIC_ORIGIN:' + origin, '--var', 'BASE_PATH:/', '--var', 'PROJECTS_CONFIG:' + JSON.stringify(projects),
      '--var', 'WORKBENCH_FEEDBACK_PROJECT_ID:' + defaultProjectId],
    {env: cleanEnv, stdio: ['ignore', 'pipe', 'pipe']});
    let spawnError;
    child.on('error', error => {spawnError = error;});
    closed = new Promise(resolve => child.once('close', resolve));
    for (const stream of [child.stdout, child.stderr]) stream.on('data', bytes => {log = (log + bytes).slice(-6000);});
    let ready = false;
    for (let attempt = 0; attempt < 150 && child.exitCode === null && !spawnError; attempt++) {
      try {
        const response = await fetch(baseURL + 'service.json', {signal: AbortSignal.timeout(1000)});
        if (response.ok && (await response.json()).server?.id === projects.server.id) {ready = true; break;}
      } catch {}
      await delay(200);
    }
    for (const secret of [admin.password, tokenKey, ...Object.values(tokens)]) log = log.replaceAll(secret, '<synthetic-secret>');
    assert.ok(ready, 'Temporary Worker failed to start: ' + (spawnError?.message ?? log));
    return await run(Object.freeze({origin, baseURL, defaultProjectId, defaultEndpoint, admin,
      syntheticToken(projectId, role) {
        assert.ok(seedDefault, 'The session fixture does not have a seeded project token');
        assert.equal(projectId, defaultProjectId);
        assert.ok(Object.hasOwn(tokens, role), 'Use a submit or manage role');
        return tokens[role];
      },
    }));
  } finally {
    if (child) {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
      await closed;
    }
    await rm(directory, {recursive: true, force: true});
  }
}
