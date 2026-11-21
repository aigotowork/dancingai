/** Explicit LAN adapter over the existing local project/session lifecycle. No authentication resources. */
import type {Plugin} from 'vite';
import {isPrivateNetworkOrigin, inspectionWebSocketBasePath} from '@dancingai/inspection-contracts/protocol';
import {createVitePlugin} from '../lifecycle/vite-plugin.js';

export interface DevelopmentLanHostOptions {
  readonly origin: string;
  readonly projectId: string;
  readonly appName: string;
  readonly runtimeUrl: string;
  readonly inspectionClientUrl: string;
  readonly reviewPageHostEntry: string;
  readonly screenshotProviderEntry?: string;
}
export function createDevelopmentLanHost(options: DevelopmentLanHostOptions): {readonly plugins: Plugin[]} {
  const runtime = new URL(options.runtimeUrl), client = new URL(options.inspectionClientUrl);
  if (!isPrivateNetworkOrigin(options.origin) || !isPrivateNetworkOrigin(runtime.origin.replace(/^ws/, 'http')) ||
      runtime.origin !== client.origin || inspectionWebSocketBasePath(runtime.href, 'runtime') !== inspectionWebSocketBasePath(client.href, 'client'))
    throw new TypeError('Development LAN requires exact private-network page and role endpoints');
  const connection = Object.freeze({projectId: options.projectId, appName: options.appName, runtimeUrl: options.runtimeUrl, inspectionClientUrl: options.inspectionClientUrl});
  const host: Plugin = {name: '@dancingai/development-lan-host', apply: 'serve', config() {return {server: {strictPort: true, cors: false}};}, configResolved(vite) {
    if (String(vite.server.port) !== new URL(options.origin).port) throw new TypeError('Development LAN page port differs from configured origin');
  }};
  return {plugins: [host, createVitePlugin({
    reviewPageHostEntry: options.reviewPageHostEntry, ...(options.screenshotProviderEntry ? {screenshotProviderEntry: options.screenshotProviderEntry} : {}),
    localProject: {status: false, registration: {readProject: async () => connection, connect: async () => connection}},
  })]};
}
