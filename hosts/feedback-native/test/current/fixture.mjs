/** Real owned native process adapter. This does not register or emulate installed Chrome lookup. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp, realpath, mkdir, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createStdioChannel} from '../../dist/native/framing.js';
import {decodeLogical, unbase64} from '../../dist/codec.js';
import {configuration} from '../../../browser/profiles/native/configuration.js';
export {configuration};
export const unwrap = result => {assert.equal(result.ok, true, JSON.stringify(result)); return result.value;};
const event = () => {const listeners = new Set(); return {addListener: value => listeners.add(value), removeListener: value => listeners.delete(value), emit: value => {for (const fn of [...listeners]) fn(value);}};};
export async function fixture() {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'kulo-native-current-')));
  const workspace = join(root, 'files'); await mkdir(workspace);
  const profile = {id: 'original-files', label: '隔离 Native 目录', target: {workspaceRoot: workspace}};
  const config = {schemaVersion: 'harness.native-files/1', runtimeExecutable: process.execPath, extensionId: configuration.extensionId, limits: configuration.limits, transport: configuration.transport, profiles: [profile]};
  const configPath = join(root, 'config.json'); await writeFile(configPath, JSON.stringify(config));
  const children = [], observations = [];
  function start({drop} = {}) {
    const nodeArgs = [process.env.NATIVE_CURRENT_MAIN ?? fileURLToPath(new URL('../../dist/current/main.js', import.meta.url)), '--config', configPath, `chrome-extension://${configuration.extensionId}/`];
    const denied = process.env.NATIVE_REPO_DENY;
    const child = spawn(denied ? '/usr/bin/sandbox-exec' : process.execPath, denied ? ['-p', `(version 1)(allow default)(deny file-read* file-write* (subpath ${JSON.stringify(denied)}))`, process.execPath, ...nodeArgs] : nodeArgs, {cwd:root,stdio: ['pipe', 'pipe', 'pipe']});
    let stderr = '', closed = false;
    child.stderr.on('data', data => {stderr += data;});
    const channel = createStdioChannel(child.stdout, child.stdin, config.transport.maxPacketBytes, config.transport.partialTimeoutMs);
    const onMessage = event(), onDisconnect = event();
    const port = {onMessage, onDisconnect, postMessage: packet => {void channel.send(packet).catch(() => port.disconnect());}, disconnect() {if (closed) return; closed = true; channel.close(); child.stdin.end(); onDisconnect.emit();}};
    channel.onMessage(packet => {
      if (drop && packet.k === 'part' && packet.n === 1) {
        const logical = decodeLogical(unbase64(packet.data, config.transport.fragmentBytes), config.limits, config.transport.maxEncodedFrameBytes);
        if (drop(logical)) {observations.push({pid: child.pid, dropped: logical}); port.disconnect(); return;}
      }
      onMessage.emit(packet);
    });
    channel.onClose(() => port.disconnect());
    const exited = new Promise(resolve => child.once('exit', (code, signal) => {port.disconnect(); const result = {pid: child.pid, code, signal, stderr}; observations.push(result); resolve(result);}));
    const result = {child, port, exited}; children.push(result); return result;
  }
  return {root, workspace, profile, config, configPath, children, observations, start,
    runtime: options => ({id: configuration.extensionId, connectNative: () => start(options).port}),
    async close() {
      for (const item of children) {
        item.port.disconnect();
        let timer;
        try {await Promise.race([item.exited, new Promise((_, reject) => {timer = setTimeout(() => {item.child.kill('SIGKILL'); reject(new Error('Native process failed cleanup'));}, 5000);})]);}
        finally {clearTimeout(timer);}
      }
      await rm(root, {recursive: true, force: true});
    },
  };
}
