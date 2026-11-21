/** Real packaged central server, trusted HTTPS/WSS proxy, native extension UI and durable readback. */
import assert from 'node:assert/strict';
import {execFileSync, spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {createServer as createHttpsServer} from 'node:https';
import {request as httpRequest} from 'node:http';
import {createServer as createPortProbe} from 'node:net';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {getCACertificates, setDefaultCACertificates} from 'node:tls';
import {pathToFileURL} from 'node:url';
import {chromium, expect} from '@playwright/test';
import {startCentralFeedbackSubject} from '../../../.tools/inspection-development/examples/central-feedback/host/main.mjs';

const graph = process.env.BROWSER_CENTRAL_GRAPH;
assert(graph, 'BROWSER_CENTRAL_GRAPH must select a freshly prepared and built inspection-central product');
const nativeLoader = process.env.BROWSER_CENTRAL_NATIVE_LOADER;
const nodeArgs = nativeLoader ? ['--import', nativeLoader] : [];
const candidate = resolve(process.env.BROWSER_CONTEXT_ARTIFACT ?? '../../examples/extensions/browser/dist');
const evidence = resolve('.artifacts/central-service-' + Date.now());
const temporary = await mkdtemp(join(tmpdir(), 'central-service-browser-'));
await mkdir(evidence, {recursive: true});
const caFile = join(execFileSync('mkcert', ['-CAROOT'], {encoding: 'utf8'}).trim(), 'rootCA.pem');
setDefaultCACertificates([...getCACertificates('default'), await readFile(caFile, 'utf8')]);
const env = {...process.env, NODE_EXTRA_CA_CERTS: caFile, INSPECTION_CENTRAL_DATA: join(temporary, 'data'), INSPECTION_CENTRAL_PRIVATE: join(temporary, 'private')};
const checks = [], peers = new Set();
let context, subject, proxy, server, active = true, serverLog = '';
const freePort = async () => {
  const probe = createPortProbe();
  await new Promise(done => probe.listen(0, '127.0.0.1', done));
  const port = probe.address().port;
  await new Promise(done => probe.close(done));
  return port;
};
const admin = (command, input) => execFileSync(process.execPath, [...nodeArgs, join(graph, 'run.mjs'), command, ...(input ? [input] : [])], {cwd: graph, env, encoding: 'utf8'});
const stopServer = async () => {
  if (!server || server.exitCode !== null) return;
  const exit = once(server, 'exit'); server.kill('SIGTERM');
  await Promise.race([exit, new Promise((_, reject) => {const timer = setTimeout(() => reject(new Error('Central shutdown did not drain')), 15000); timer.unref();})]);
  assert.equal(server.exitCode, 0, serverLog);
};
try {
  context = await chromium.launchPersistentContext(join(temporary, 'profile-probe'), {executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: false, args: ['--enable-unsafe-extension-debugging'], ignoreDefaultArgs: ['--disable-extensions']});
  const cdp = await context.browser().newBrowserCDPSession();
  const extension = await cdp.send('Extensions.loadUnpacked', {path: candidate});
  const extensionOrigin = `chrome-extension://${extension.id}`;
  await context.close(); context = undefined;
  const tlsPort = await freePort(), subjectPort = await freePort();
  const publicOrigin = `https://127.0.0.1:${tlsPort}`, subjectOrigin = `http://127.0.0.1:${subjectPort}`;
  execFileSync('mkcert', ['-cert-file', join(temporary, 'cert.pem'), '-key-file', join(temporary, 'key.pem'), '127.0.0.1', 'localhost'], {stdio: 'ignore'});
  proxy = createHttpsServer({key: await readFile(join(temporary, 'key.pem')), cert: await readFile(join(temporary, 'cert.pem'))}, (req, res) => {
    const outgoing = httpRequest(`http://127.0.0.1:8822${req.url}`, {method: req.method, headers: req.headers}, answer => {res.writeHead(answer.statusCode, answer.headers); answer.pipe(res);});
    outgoing.on('error', () => {res.writeHead(503); res.end();}); req.pipe(outgoing);
  });
  proxy.on('upgrade', (req, socket, head) => {
    peers.add(socket); socket.on('close', () => peers.delete(socket));
    const outgoing = httpRequest(`http://127.0.0.1:8822${req.url}`, {headers: req.headers});
    outgoing.on('upgrade', (answer, peer, peerHead) => {
      peers.add(peer); peer.on('close', () => peers.delete(peer));
      socket.write('HTTP/1.1 101 Switching Protocols\r\n' + Object.entries(answer.headers).map(([key, value]) => `${key}: ${value}\r\n`).join('') + '\r\n');
      if (peerHead.length) socket.write(peerHead); if (head.length) peer.write(head);
      peer.pipe(socket); socket.pipe(peer);
    });
    outgoing.on('response', answer => socket.end(`HTTP/1.1 ${answer.statusCode} Denied\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`));
    outgoing.on('error', () => socket.destroy()); outgoing.end();
  });
  await new Promise(done => proxy.listen(tlsPort, '127.0.0.1', done));
  const input = join(temporary, 'bootstrap.json');
  await writeFile(input, JSON.stringify({id: 'central-browser', name: '中央反馈', reviewLabel: 'Browser acceptance', serverOrigin: publicOrigin, clientOrigins: [extensionOrigin], developers: [{id: 'browser', principalId: 'browser-editor', origin: subjectOrigin}]}), {mode: 0o600});
  admin('init'); admin('migrate'); admin('bootstrap', input);
  const configFile = join(env.INSPECTION_CENTRAL_PRIVATE, 'central-browser-browser.json');
  const config = JSON.parse(await readFile(configFile, 'utf8'));
  const portableFile = join(temporary, 'portable.json');
  await writeFile(portableFile, JSON.stringify({server: {id: 'central-browser', name: '中央反馈'}, projectId: config.projectId, space: {id: 'inspection', name: 'Inspection', directory: 'annotations', contextDirectory: 'contexts', existingRecords: {access: 'read-write'}}, allowedOrigins: [extensionOrigin, subjectOrigin]}), {mode: 0o600});
  admin('configure-portable', portableFile);
  const startServer = async () => {
    server = spawn(process.execPath, [...nodeArgs, join(graph, 'run.mjs'), 'serve'], {cwd: graph, env, stdio: ['ignore', 'pipe', 'pipe']});
    server.stdout.on('data', chunk => {serverLog += chunk;}); server.stderr.on('data', chunk => {serverLog += chunk;});
    await expect.poll(async () => {if (server.exitCode !== null) throw new Error(serverLog); return fetch(publicOrigin + '/health').then(r => r.ok).catch(() => false);}, {timeout: 20000}).toBe(true);
  };
  await startServer();
  subject = await startCentralFeedbackSubject({configFile, cacheDirectory: join(temporary, 'vite-cache'), authorizeDocument: async ({request, binding, signal}) => active && !signal.aborted && binding.origin === subjectOrigin && request.headers.origin === subjectOrigin});
  const browserEvidence = join(evidence, 'browser');
  const browserLog = await new Promise((done, reject) => {
    const child = spawn(process.execPath, [join(import.meta.dirname, 'service-feedback-browser.mjs')], {cwd: resolve(import.meta.dirname, '..'), env: {...env, BROWSER_CONTEXT_URL: subject.origin, BROWSER_CONTEXT_API_ORIGIN: publicOrigin, BROWSER_CONTEXT_CREDENTIAL_FILE: configFile, BROWSER_CONTEXT_SUBJECT_SELECTOR: 'section[aria-labelledby="order-title"] button', BROWSER_CONTEXT_COMPONENT_NAME: 'OrderSummary', BROWSER_CONTEXT_SPACE_LABEL: '中央反馈 / Inspection', BROWSER_FEEDBACK_STORAGE: 'sqlite', BROWSER_CONTEXT_EVIDENCE: browserEvidence}, stdio: ['ignore', 'pipe', 'pipe']});
    let output = ''; child.stdout.on('data', chunk => {output += chunk;}); child.stderr.on('data', chunk => {output += chunk;});
    child.on('error', reject); child.on('exit', code => code === 0 ? done(output) : reject(new Error(output)));
  });
  await writeFile(join(evidence, 'browser.log'), browserLog);
  checks.push('maintained product init/migrate/bootstrap/configure-portable/serve behind verified trusted HTTPS and real WSS; native Sidebar full two-source flow');
  const manifest = JSON.parse(await readFile(new URL('../../api/package.json', import.meta.url), 'utf8'));
  const entry = manifest.exports['./feedback'];
  const {openFeedbackClient} = await import(new URL('../../api/' + (typeof entry === 'string' ? entry : entry.import), import.meta.url));
  const headers = {Origin: extensionOrigin, authorization: 'Bearer ' + config.clientCredential};
  const client = await openFeedbackClient({origin: publicOrigin, serverId: 'central-browser', headers});
  const saved = JSON.parse(await readFile(join(browserEvidence, 'saved-feedback.json'), 'utf8'));
  await stopServer(); await startServer();
  const recovered = await client.lookupRequest({spaceId: 'inspection', requestId: saved.attempt.input.requestId});
  assert.equal(recovered.result.feedbackId, saved.attempt.result.feedbackId);
  const read = await client.readFeedback({spaceId: 'inspection', feedbackId: saved.attempt.result.feedbackId});
  assert.equal(read.record.record.metadata.status, 'resolved');
  assert.equal(read.discussion.responses.items.length, 1);
  assert.equal((await client.listContexts({spaceId: 'inspection'})).items.length, 2);
  assert.equal((await client.listFeedback({spaceId: 'inspection'})).items.length, 1);
  for (const token of ['', 'invalid', (await readFile(join(env.INSPECTION_CENTRAL_PRIVATE, 'operator.secret'), 'utf8')).trim()]) {
    const response = await fetch(publicOrigin + '/api/v1/feedback-service/discovery', {method: 'POST', headers: {Origin: extensionOrigin, 'content-type': 'application/json', ...(token ? {authorization: 'Bearer ' + token} : {})}, body: '{}'});
    assert.equal(response.status, 401);
  }
  checks.push('actual packaged service restart preserves two contexts, one feedback, discussion/status and immutable original request receipt; missing/invalid/operator credentials refused');
  await writeFile(join(evidence, 'result.json'), JSON.stringify({status: 'pass', graph, candidate, publicOrigin, subjectOrigin, extensionOrigin, checks, browserEvidence, recovered, read}, null, 2));
  console.log(JSON.stringify({evidence, checks}));
} catch (error) {
  await writeFile(join(evidence, 'failure.json'), JSON.stringify({error: String(error), checks, serverLog}, null, 2));
  throw error;
} finally {
  active = false;
  await context?.close(); await subject?.close();
  await stopServer();
  for (const peer of peers) peer.destroy();
  if (proxy?.listening) {proxy.closeAllConnections(); await new Promise(done => proxy.close(done));}
  await rm(temporary, {recursive: true, force: true});
}
