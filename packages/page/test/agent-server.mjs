/** Own a real temporary Vite/API/Runtime host; no shared build or running instance. */
import {createServer} from 'vite';
import {createServer as createPortReservation} from 'node:net';
import {mkdtemp, rm, cp, symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {once} from 'node:events';

export async function startAgentApp() {
  const directory = await mkdtemp(join(tmpdir(), 'dancingai-agent-'));
  const reservation = createPortReservation().listen(0, '127.0.0.1'); await once(reservation, 'listening');
  const port = reservation.address().port; await new Promise(resolve => reservation.close(resolve));
  const sourceRoot = join(directory, 'app'), workspace = fileURLToPath(new URL('../../../', import.meta.url));
  await cp(fileURLToPath(new URL('./agent-app/', import.meta.url)), sourceRoot, {recursive: true});
  await symlink(join(workspace, 'node_modules'), join(sourceRoot, 'node_modules'), 'dir');
  const environment = {DANCINGAI_AGENT_TEST_PORT: String(port), DANCINGAI_AGENT_TEST_DATA: join(directory, 'data'), DANCINGAI_AGENT_TEST_WORKSPACE: workspace};
  const original = Object.fromEntries(Object.keys(environment).map(key => [key, process.env[key]]));
  Object.assign(process.env, environment);
  function restore() {for (const [key, value] of Object.entries(original)) {if (value === undefined) delete process.env[key]; else process.env[key] = value;}}
  let app;
  try {
    app = await createServer({root: sourceRoot, configFile: join(sourceRoot, 'vite.config.mjs')});
    await app.listen();
  } catch (error) {await app?.close(); restore(); await rm(directory, {recursive: true, force: true}); throw error;}
  return {url: `http://127.0.0.1:${port}/`, app, directory, sourceRoot, async close() {try {await app.close();} finally {restore(); await rm(directory, {recursive: true, force: true});}}};
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const fixture = await startAgentApp();
  console.log(JSON.stringify({agentFixture: fixture.url}));
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => {void fixture.close().then(() => process.exit(0), error => {console.error(error); process.exit(1);});});
}
