/** Explicit single-project development live sessions. No credential or authentication exchange. */
import {isPrivateNetworkOrigin} from '@dancingai/inspection-contracts/protocol';
import {createLocalInspectionBinding} from '../inspection/server/index.js';

export function createDevelopmentLanInspection(native, {publicOrigin, portable, projects, basePath}) {
  if (!portable || portable.access?.mode !== 'public' || projects.length !== 1 || projects[0].projectId !== portable.projectId ||
      ![publicOrigin, ...portable.allowedOrigins].every(isPrivateNetworkOrigin))
    throw new TypeError('Development LAN requires one explicit public project and exact private-network origins');
  const origins = new Set([publicOrigin, ...portable.allowedOrigins]);
  const host = new URL(publicOrigin).host;
  const live = createLocalInspectionBinding({basePath, projectId: portable.projectId, storageMode: 'volatile', maxPayloadBytes: native.limits.maxPayloadBytes, requestTimeoutMs: native.limits.requestTimeoutMs});
  return {...native,
    async open() {await native.open(); try {await live.open();} catch(error) {await native.close(); throw error;}},
    async close() {const results = await Promise.allSettled([live.close(), native.close()]); const failed = results.find(r => r.status === 'rejected'); if(failed) throw failed.reason;},
    handleUpgrade(request, socket, head) {
      const single = name => request.rawHeaders.filter((v,i) => i % 2 === 0 && v.toLowerCase() === name).length === 1;
      if (request.headers.host !== host || !single('host') || !single('origin') || !origins.has(request.headers.origin) ||
          request.headers.authorization !== undefined || request.headers['sec-websocket-protocol'] !== undefined || request.url?.includes('?')) {
        socket.destroy(); return true;
      }
      return live.handleUpgrade(request, socket, head);
    },
  };
}
