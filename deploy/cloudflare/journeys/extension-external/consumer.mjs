/** Build, publish and verify the public source-map guide from an independent Node/Vite consumer. */
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {createHash, randomUUID} from 'node:crypto';
import {readFile, readdir, writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {createRequire, SourceMap} from 'node:module';
import {dirname, join, relative, resolve} from 'node:path';
import {promisify} from 'node:util';

const exec = promisify(execFile);
const vitePackage = createRequire(import.meta.url).resolve('vite/package.json');
const cliName = 'dancingai-v5.mjs';
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const localFetch = (url, init) => fetch(url, {redirect: 'error', signal: AbortSignal.timeout(20_000), ...init});
const media = {'.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css'};

export async function withBusinessSite(run) {
  const files = new Map();
  const server = createServer((request, response) => {
    const asset = files.get(request.url);
    if (!asset) return response.writeHead(404).end();
    response.writeHead(200, {'content-type': asset.type}).end(asset.bytes);
  });
  await new Promise((resolve, reject) => server.listen(0, '127.0.0.1', resolve).once('error', reject));
  const origin = 'http://127.0.0.1:' + server.address().port;
  try {
    return await run({origin, serve(path, bytes, extension = '.html') {files.set(path, {bytes, type: media[extension]});}});
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}

export async function createConsumerProject(fixture, site, idPrefix, targetLabel) {
  const base = new URL(fixture.baseURL);
  assert.equal(base.origin, fixture.origin);
  assert.equal(base.protocol, 'http:');
  assert.equal(base.hostname, '127.0.0.1', 'Journeys may write only to the disposable loopback Worker');
  assert.notEqual(site.origin, base.origin, 'Business page must be on a different origin');
  const accountPost = (path, body, cookie) => localFetch(new URL('account/' + path, base), {
    method: 'POST', body: JSON.stringify(body),
    headers: {'content-type': 'application/json', origin: base.origin, ...(cookie && {cookie})},
  });
  const login = await accountPost('login', fixture.admin);
  assert.equal(login.status, 200, 'Synthetic owner session could not sign in');
  const session = login.headers.get('set-cookie')?.split(';', 1)[0];
  assert.ok(session, 'Synthetic owner session did not issue a cookie');
  const id = idPrefix + '-' + randomUUID().slice(0, 8), name = 'Release test ' + id;
  const created = await accountPost('projects', {id, name, allowedOrigins: [site.origin]}, session);
  assert.equal(created.status, 201, 'Synthetic owner could not create its project');
  const {project, tokens} = await created.json();
  assert.deepEqual({id: project.id, allowedOrigins: project.allowedOrigins}, {id, allowedOrigins: [site.origin]});
  assert.ok(tokens.submit && tokens.manage && tokens.submit !== tokens.manage, 'Separate synthetic submit and manage roles are required');
  return {id, name, targetLabel, endpoint: new URL('projects/' + id + '/', base).href, submit: tokens.submit, manage: tokens.manage};
}

export async function verifyHostedGuide(project, assetsDir) {
  const path = 'docs/guides/source-maps.md';
  const response = await localFetch(new URL(path, project.endpoint));
  assert.equal(response.status, 200);
  const body = Buffer.from(await response.arrayBuffer());
  assert.ok(body.equals(await readFile(join(assetsDir, path))), 'Hosted guide differs from the staged guide');
  for (const step of ["sourcemap: 'hidden'", 'markFeedbackSource(element, new Error())',
    'collectSourceBuild', 'publishSourceBuild', 'readFeedbackSourcePositions']) assert.ok(body.includes(step), 'Missing recipe step: ' + step);
}

export async function buildBusinessPage(directory, site, project) {
  const {version} = JSON.parse(await readFile(vitePackage, 'utf8'));
  const output = join(directory, 'dist'), file = 'business.js';
  const assetsBase = site.origin + '/shop/';
  const build = {projectId: project.id, buildId: 'external-' + randomUUID()};
  // As in the guide: body script before the entry module, and the actual origin and mount prefix passed to Vite.
  await writeFile(join(directory, 'index.html'), `<!doctype html><html><head><meta charset="utf-8"><title>External source map fixture</title></head>
<body><main><h1>External source map fixture</h1></main>
<script src="${project.endpoint}dancingai.js" data-endpoint="${project.endpoint}"
  data-project-id="%VITE_PROJECT_ID%" data-build-id="%VITE_BUILD_ID%"></script>
<script type="module" src="/${file}"></script></body></html>`);
  const source = `const element = document.createElement('button');
element.id = 'external-business-target';
element.type = 'button';
element.textContent = ${JSON.stringify(project.targetLabel)};
element.onclick = () => { element.textContent = 'Business action fired'; };
document.querySelector('main').append(element);
window.DancingAI.markFeedbackSource(element, new Error());
`;
  await writeFile(join(directory, file), source);
  await writeFile(join(directory, 'vite.config.mjs'), "export default {build: {sourcemap: 'hidden'}};\n");
  await exec(process.execPath, [join(dirname(vitePackage), 'bin/vite.js'), 'build', '--base=' + assetsBase], {
    cwd: directory, env: {PATH: process.env.PATH, VITE_PROJECT_ID: build.projectId, VITE_BUILD_ID: build.buildId},
    timeout: 45_000,
  });
  const index = await readFile(join(output, 'index.html'));
  assert.ok(index.includes('data-project-id="' + build.projectId + '"') && index.includes('data-build-id="' + build.buildId + '"'));
  site.serve('/shop/', index);
  const [script] = (await readdir(join(output, 'assets'))).filter(name => name.endsWith('.js'));
  assert.ok(script, 'Vite did not emit the marked business script');
  const relativeScript = 'assets/' + script, pathname = '/shop/' + relativeScript;
  const bytes = await readFile(join(output, relativeScript));
  const privateMapFile = join(output, relativeScript + '.map');
  const privateMapBytes = await readFile(privateMapFile);
  const privateMap = JSON.parse(privateMapBytes);
  assert.ok(!bytes.includes('sourceMappingURL'), 'Hidden map must not be referenced by the business script');
  assert.ok(privateMap.sourcesContent?.includes(source), 'Missing the same-build private map for the fixture source');
  site.serve(pathname, bytes, '.js');
  const scriptURL = new URL(relativeScript, assetsBase).href;
  assert.equal((await localFetch(scriptURL + '.map')).status, 404, 'The private map must not be publicly fetchable');
  const scriptDigest = sha256(bytes);
  function sourceLocation(evidence) {
    assert.equal(evidence.kind, 'generated');
    assert.equal(evidence.script, scriptURL, 'Captured script must be the JS served to Chrome');
    const entry = new SourceMap(privateMap).findEntry(evidence.line - 1, evidence.column);
    assert.ok(entry.originalSource, 'No private map entry covers the submitted coordinate');
    const location = {file: relative(directory, resolve(dirname(privateMapFile), entry.originalSource)),
      line: entry.originalLine + 1, column: entry.originalColumn};
    const sourceLines = source.split('\n'), mark = sourceLines.findIndex(line => line.startsWith('window.DancingAI.markFeedbackSource'));
    assert.equal(location.file, file);
    assert.equal(location.line, mark + 1, 'Independent map reading must locate the actual markFeedbackSource call');
    assert.ok(location.column >= 0 && location.column < sourceLines[mark].length);
    return location;
  }
  return {version, build, assetsBase, scriptURL, scriptDigest, mapDigest: sha256(privateMapBytes), sourceLocation};
}

export async function downloadProjectClient(directory, project, assetsDir) {
  const response = await localFetch(new URL('tools/' + cliName, project.endpoint));
  assert.equal(response.status, 200, 'Public CLI download failed');
  assert.equal(response.headers.get('content-disposition'), 'attachment; filename="' + cliName + '"');
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.ok(bytes.equals(await readFile(join(assetsDir, 'tools', cliName))), 'Downloaded CLI differs from the candidate');
  await writeFile(join(directory, cliName), bytes);
  async function node(args, token, env) {
    const {stdout} = await exec(process.execPath, args, {cwd: directory, timeout: 55_000,
      env: {PATH: process.env.PATH, DANCINGAI_ENDPOINT: project.endpoint, DANCINGAI_TOKEN: token, ...env}});
    return JSON.parse(stdout);
  }
  const discover = role => node(['./' + cliName, 'discover'], project[role]);
  const sdk = (body, token = project.manage, env) => node(['--input-type=module', '-e', body], token, env);
  const commonDiscovery = {endpoint: project.endpoint, protocol: 'feedback-service/v5', id: project.id};
  for (const role of ['manage', 'submit']) {
    const cli = await discover(role);
    assert.deepEqual({endpoint: cli.endpoint, protocol: cli.protocol, id: cli.project.id}, commonDiscovery);
    assert.equal(cli.project.capabilities.read, role === 'manage');
  }
  const discovery = await sdk(`
    import {openProjectClient} from './${cliName}';
    const client = await openProjectClient();
    console.log(JSON.stringify(client.discovery));
  `);
  assert.deepEqual({endpoint: discovery.endpoint, protocol: discovery.protocol, id: discovery.project.id}, commonDiscovery);
  assert.equal(discovery.project.capabilities.read, true);
  return {sdk, digest: sha256(bytes)};
}

export async function publishBuild({sdk}, {build, assetsBase, scriptURL, scriptDigest}) {
  const {receipt, inventory, sanitized} = await sdk(`
    import {collectSourceBuild, publishSourceBuild} from './${cliName}';
    const env = process.env;
    const publication = await collectSourceBuild({projectId: env.VITE_PROJECT_ID, buildId: env.VITE_BUILD_ID,
      assetsBase: env.ASSETS_BASE, output: 'dist', sourceRoot: '.'});
    const inventory = publication.scripts.map(({url, sha256}) => ({url, sha256}));
    const sanitized = publication.scripts.every(({map}) => !Object.hasOwn(map, 'sourcesContent'));
    const receipt = await publishSourceBuild({endpoint: env.DANCINGAI_ENDPOINT, token: env.DANCINGAI_TOKEN, publication});
    console.log(JSON.stringify({receipt, inventory, sanitized}));
  `, undefined, {VITE_PROJECT_ID: build.projectId, VITE_BUILD_ID: build.buildId, ASSETS_BASE: assetsBase});
  assert.ok(sanitized, 'CI must not publish source contents');
  assert.deepEqual(inventory, [{url: scriptURL, sha256: scriptDigest}], 'CI map must describe the exact JS from the one business build');
  assert.deepEqual(receipt, {...build, state: 'published', scripts: inventory.length});
  return receipt;
}

export async function readMappedFeedback({sdk}, feedbackId, buildId) {
  return sdk(`
    import {openProjectClient} from './${cliName}';
    const client = await openProjectClient();
    const {FEEDBACK_ID: feedbackId, VITE_BUILD_ID: buildId} = process.env;
    const feedback = await client.readFeedback({feedbackId});
    const positions = await client.readFeedbackSourcePositions({feedbackId});
    const builds = await client.readSourceBuilds({buildId});
    console.log(JSON.stringify({feedback, positions, builds}));
  `, undefined, {FEEDBACK_ID: feedbackId, VITE_BUILD_ID: buildId});
}
