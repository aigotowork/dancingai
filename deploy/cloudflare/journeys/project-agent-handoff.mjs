/** Exercise the literal Workbench clipboard instructions outside the repository. */
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {promisify} from 'node:util';
import {PROJECT_CLI_FILENAME, PROJECT_CLI_SUFFIX} from '@dancingai/api/service';

const run = promisify(execFile);
const commands = text => Array.from(text.matchAll(/^```bash\n([\s\S]*?)^```$/gm), match => match[1]);
const invalid = 'invalid-' + crypto.randomUUID();

export async function verifyAgentHandoff({candidate, project, alternate, inbox, install, manage, submit, webpage}) {
  const secrets = [project.manage, project.submit, alternate.manage, invalid];
  function assertNoCredentials(text) {
    assert.ok(!secrets.some(token => text.includes(token)), 'A project credential was exposed');
  }
  for (const prompt of [manage, submit]) {
    assertNoCredentials(prompt);
    assert.ok(prompt.includes(JSON.stringify(project.name)), 'Project name changed in the handoff');
    assert.ok(prompt.includes('24.21.0'));
  }
  assert.ok(submit.includes(webpage));
  assert.ok(submit.includes('authentication as pending'));
  const [bootstrap, read] = commands(manage);
  const [submitBootstrap] = commands(submit);
  assert.ok(bootstrap && read && submitBootstrap, 'Expected executable CLI recipes in the copied tasks');
  assertNoCredentials(install);
  assert.ok(bootstrap.startsWith(install + ' &&\n') && submitBootstrap.startsWith(install + ' &&\n'));

  const cliBytes = await readFile(join(candidate.assetsDir, PROJECT_CLI_SUFFIX));
  async function execute(script, token, env = {}) {
    const cwd = await mkdtemp(join(tmpdir(), 'dancingai-agent-handoff-'));
    try {
      const result = await run('bash', ['-c', script], {cwd, timeout: 30000,
        env: {PATH: process.env.PATH, ...(token === undefined ? {} : {DANCINGAI_TOKEN: token}), ...env}})
        .then(({stdout, stderr}) => ({code: 0, stdout, stderr}),
          ({code, stdout, stderr}) => ({code, stdout: stdout ?? '', stderr: stderr ?? ''}));
      assertNoCredentials(result.stdout + result.stderr);
      assert.deepEqual(await readFile(join(cwd, '.dancingai', 'bin', PROJECT_CLI_FILENAME)), cliBytes,
        'Installed CLI must match the staged candidate');
      if (script.includes('DANCINGAI_CONNECT')) {
        const configFile = await readFile(join(cwd, '.dancingai', 'connection.json'), 'utf8');
        assertNoCredentials(configFile);
        assert.deepEqual(Object.keys(JSON.parse(configFile)).sort(), ['endpoint', 'expectedRole', 'projectId', 'tokenEnv']);
      }
      return result;
    } finally {await rm(cwd, {recursive: true, force: true});}
  }

  const installed = await execute(install + ' && dancingai --help');
  assert.equal(installed.code, 0, installed.stderr);
  assert.match(installed.stdout, /^dancingai \[/);
  const success = await execute(bootstrap + '\n' + read, project.manage, {FEEDBACK_ID: inbox.feedbackId,
    DANCINGAI_ENDPOINT: `https://unused.invalid/projects/${project.id}/`, DANCINGAI_ORIGIN: 'https://unused.invalid',
    DANCINGAI_CONNECTION_CONFIG: '@absent.json'});
  assert.equal(success.code, 0, success.stderr);
  const [discovery, list, selected] = success.stdout.trim().split('\n').map(line => JSON.parse(line));
  assert.equal(discovery.protocol, 'feedback-service/v5');
  assert.equal(discovery.endpoint, project.endpoint);
  assert.equal(discovery.project.id, project.id);
  assert.ok(discovery.actor.id);
  assert.equal(discovery.project.capabilities.read, true);
  assert.ok(list.items.some(item => item.address === inbox.feedbackId));
  assert.equal(selected.feedbackId, inbox.feedbackId);
  assert.equal(selected.record.record.content, inbox.body);

  for (const [script, token, error] of [
    [bootstrap, undefined, /missing-project-token/],
    [bootstrap, invalid, /401/],
    [bootstrap, project.submit, /project-role-mismatch/],
    [bootstrap.replace(JSON.stringify(project.endpoint), JSON.stringify(alternate.endpoint)), alternate.manage, /project-identity-changed/],
  ]) {
    const refused = await execute(script, token);
    assert.equal(refused.code, 1);
    assert.equal(refused.stdout, '');
    assert.match(refused.stderr, error);
  }
  const submitResult = await execute(submitBootstrap, project.submit);
  assert.equal(submitResult.code, 0, submitResult.stderr);
  const submitDiscovery = JSON.parse(submitResult.stdout);
  assert.equal(submitDiscovery.project.capabilities.create, true);
  assert.equal(submitDiscovery.project.capabilities.read, false);
  assert.notEqual(submitDiscovery.actor.id, discovery.actor.id);
  const deniedList = await execute(submitBootstrap + '\ndancingai feedback list', project.submit);
  assert.equal(deniedList.code, 1);
  assert.match(deniedList.stderr, /403/);
  assert.equal(deniedList.stdout, submitResult.stdout);

  for (const path of ['llms.txt', 'docs/guides/project-quickstart.md', 'docs/guides/source-maps.md']) {
    const response = await fetch(project.endpoint + path, {redirect: 'error'});
    assert.equal(response.status, 200);
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.deepEqual(bytes, await readFile(join(candidate.assetsDir, path)));
    if (path.endsWith('project-quickstart.md')) {
      const installBody = text => text.match(/\n(url=\$1 bin=\$2\n[\s\S]*?\nDANCINGAI_INSTALL\nexport PATH=.*)/)?.[1];
      assert.ok(installBody(install));
      assert.equal(installBody(bytes.toString('utf8')), installBody(install));
    }
  }
}
