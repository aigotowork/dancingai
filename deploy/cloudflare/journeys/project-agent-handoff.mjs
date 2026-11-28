/** Start as a caller with only the copied brief and public project documents. */
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {PROJECT_CLI_SUFFIX, PROJECT_SDK_PREVIEW_SUFFIX} from '@dancingai/api/service/fetch';

const run = promisify(execFile);
const blocks = (text, lang) => Array.from(text.matchAll(new RegExp('^```' + lang + '\\n([\\s\\S]*?)^```$', 'gm')), match => match[1]);

export async function verifyAgentHandoff({candidate, project, alternate, inbox, brief}) {
  const invalid = 'invalid-' + crypto.randomUUID();
  function assertNoCredentials(text) {
    assert.ok(![project.token, alternate.token, invalid].some(token => text.includes(token)), 'A project credential was exposed');
  }
  assertNoCredentials(brief);
  assert.ok(brief.includes(JSON.stringify(project.name)) && brief.includes(project.endpoint));
  assert.ok(!brief.includes('```') && !brief.includes('DANCINGAI_TOKEN'), 'Clipboard handoff should only identify the project and its guides');
  const link = brief.match(/^先读接入指引：(https?:\/\/[^\s]+)$/m)?.[1];
  assert.equal(link, project.endpoint + 'docs/guides/agent-onboarding.md');
  assert.ok(brief.includes(project.endpoint + 'llms.txt'));

  async function download(url, path) {
    const response = await fetch(url, {redirect: 'error', signal: AbortSignal.timeout(10_000)});
    assert.equal(response.status, 200);
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.deepEqual(bytes, await readFile(join(candidate.assetsDir, path)));
    return bytes;
  }
  const guidePath = 'docs/guides/agent-onboarding.md';
  const guide = (await download(link, guidePath)).toString('utf8');
  await download(project.endpoint + 'llms.txt', 'llms.txt');
  for (const [anchor, path] of [['submit', 'project-quickstart.md'], ['cli', 'project-cli.md'], ['sdk', 'project-cli.md']]) {
    assert.ok(guide.includes('](' + path + '#' + anchor + ')'));
    const page = new URL(path, link).href;
    const content = (await download(page, 'docs/guides/' + path)).toString('utf8');
    assert.ok(content.includes('id="' + anchor + '"'));
  }

  const cliGuide = await readFile(join(candidate.assetsDir, 'docs/guides/project-cli.md'), 'utf8');
  const webGuide = await readFile(join(candidate.assetsDir, 'docs/guides/project-quickstart.md'), 'utf8');
  const pageScript = blocks(webGuide, 'html')[0]?.replaceAll('https://feedback.example.com/projects/acme/', project.endpoint);
  assert.ok(pageScript?.includes('src="' + project.endpoint + 'dancingai.js"'));
  assert.ok(pageScript.includes('data-endpoint="' + project.endpoint + '"'));
  assertNoCredentials(pageScript);
  const install = blocks(cliGuide, 'bash').find(block => block.startsWith('PROJECT_URL='));
  assert.ok(install);
  const cwd = await mkdtemp(join(tmpdir(), 'dancingai-agent-handoff-'));
  try {
    const home = join(cwd, 'fresh home');
    const app = join(cwd, 'app');
    await mkdir(home);
    await mkdir(app);
    await writeFile(join(app, 'package.json'), '{"type":"module","private":true}');
    const baseEnv = {PATH: process.env.PATH, HOME: home, PROJECT_URL: project.endpoint, npm_config_fetch_retries: '0'};
    const cli = join(home, '.local', 'bin', 'dancingai');
    function shell(script) {
      return run('bash', ['-c', script], {cwd: app, env: baseEnv, timeout: 30_000});
    }
    await shell(install.replace(/^PROJECT_URL=.*\n/, ''));
    assert.deepEqual(await readFile(cli), await readFile(join(candidate.assetsDir, PROJECT_CLI_SUFFIX)));
    await assert.rejects(readFile(join(app, 'dancingai.connection.json')), {code: 'ENOENT'});
    const invoke = (token, ...args) => run(cli, ['--endpoint', project.endpoint, '--token-env', 'DANCINGAI_TOKEN', ...args], {
      cwd: app, env: {...baseEnv, ...(token === undefined ? {} : {DANCINGAI_TOKEN: token}),
        DANCINGAI_ENDPOINT: 'https://unused.invalid/projects/unrelated/'}, timeout: 15_000,
    });
    async function read(args) {
      const {stdout, stderr} = await invoke(project.token, ...args);
      assertNoCredentials(stdout + stderr);
      return JSON.parse(stdout);
    }
    const discovery = await read(['discover']);
    assert.equal(discovery.endpoint, project.endpoint);
    assert.equal(discovery.protocol, 'feedback-service/v5');
    assert.equal(discovery.project.id, project.id);
    assert.ok(discovery.actor.id && discovery.project.capabilities.read);
    const list = await read(['feedback', 'list']);
    assert.ok(list.items.some(item => item.address === inbox.feedbackId));
    const selected = await read(['feedback', 'read', '--', inbox.feedbackId]);
    assert.equal(selected.record.record.content, inbox.body);

    for (const [token, args, reason] of [
      [undefined, ['discover'], /missing-project-token/],
      [invalid, ['discover'], /401/],
      [alternate.token, ['discover'], /401/],
    ]) await assert.rejects(invoke(token, ...args), error => {
      assertNoCredentials(error.stdout + error.stderr);
      return error.code === 1 && error.stdout === '' && reason.test(error.stderr);
    });

    const sdk = await download(project.endpoint + PROJECT_SDK_PREVIEW_SUFFIX, PROJECT_SDK_PREVIEW_SUFFIX);
    const filename = join(app, 'dancingai-sdk-preview.tgz');
    await writeFile(filename, sdk);
    await run('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', './dancingai-sdk-preview.tgz'], {
      cwd: app, env: baseEnv, timeout: 45_000,
    });
    const example = blocks(cliGuide, 'js')[0];
    assert.ok(example.includes("from '@dancingai/sdk'"));
    const entry = join(app, 'read.mjs');
    await writeFile(entry, example.replace('https://feedback.example.com/projects/acme/', project.endpoint));
    const {stdout, stderr} = await run(process.execPath, [entry], {
      cwd: app, env: {...baseEnv, DANCINGAI_TOKEN: project.token}, timeout: 15_000,
    });
    assertNoCredentials(stdout + stderr);
    assert.ok(stdout.includes(inbox.feedbackId));
    await run(process.execPath, [fileURLToPath(import.meta.resolve('typescript/bin/tsc')), '--allowJs', '--checkJs',
      '--noEmit', '--strict', '--skipLibCheck', '--target', 'ES2022', '--module', 'NodeNext', '--typeRoots',
      fileURLToPath(new URL('../../../node_modules/@types', import.meta.url)), '--types', 'node', entry], {cwd: app, timeout: 45_000});
  } finally {await rm(cwd, {recursive: true, force: true});}
}
