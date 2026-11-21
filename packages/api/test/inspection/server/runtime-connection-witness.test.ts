/** @aiPurpose Verify public local connection witnesses against real sockets, including reused session names. */
import {once} from 'node:events';
import {createServer} from 'node:http';
import {expect, it, vi} from 'vitest';
import {WebSocket} from 'ws';
import {PROTOCOL_VERSION, RPC_METHODS} from '@dancingai/inspection-contracts/protocol';
import {createLocalInspectionBinding} from '../../../src/inspection/server/index.js';
import {RuntimeSessionManager} from '../../../src/inspection/server/runtime/sessions.js';

it('fences the captured socket permanently across same-name replacement and host closure', async () => {
  const original = RuntimeSessionManager.prototype.addSession;
  const reuse = vi.spyOn(RuntimeSessionManager.prototype, 'addSession').mockImplementation(function(this: RuntimeSessionManager, socket, registration, projectId) {
    return original.call(this, socket, registration, projectId, 'same-session');
  });
  const binding = createLocalInspectionBinding({projectId: 'project'});
  const http = createServer();
  http.on('upgrade', (request, socket, head) => binding.handleUpgrade(request, socket, head));
  const sockets: WebSocket[] = [];
  try {
    await binding.open(); http.listen(0, '127.0.0.1'); await once(http, 'listening');
    const address = http.address(); if (!address || typeof address === 'string') throw new Error('No listener');
    async function connect() {
      const socket = new WebSocket(`ws://127.0.0.1:${(address as {port: number}).port}/runtime`); sockets.push(socket);
      await once(socket, 'open'); const response = once(socket, 'message');
      socket.send(JSON.stringify({type: 'request', id: 'register', method: RPC_METHODS.runtimeRegister,
        params: {role: 'runtime', protocolVersion: PROTOCOL_VERSION, appName: 'actual-page'}}));
      expect(JSON.parse(String((await response)[0]))).toMatchObject({ok: true, result: {id: 'same-session'}});
      return socket;
    }
    const first = await connect(), witness = binding.inspection.captureRuntimeConnection('same-session');
    expect(witness?.current()).toBe(true);
    const closed = once(first, 'close'); first.close(); await closed;
    await vi.waitFor(() => expect(binding.inspection.listSessions()).toHaveLength(0));
    expect(witness?.current()).toBe(false);
    await connect();
    expect(binding.inspection.listSessions()[0]?.id).toBe('same-session');
    expect(witness?.current()).toBe(false);
    const next = binding.inspection.captureRuntimeConnection('same-session'); expect(next?.current()).toBe(true);
    await binding.close(); expect(next?.current()).toBe(false); expect(witness?.current()).toBe(false);
  } finally {
    reuse.mockRestore(); for (const socket of sockets) socket.terminate(); await binding.close();
    http.closeAllConnections(); await new Promise<void>(resolve => http.close(() => resolve()));
  }
}, 10000);
