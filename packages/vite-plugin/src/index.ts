/// <reference path="./types/picomatch.d.ts" />

import type { Plugin } from "vite";
export type { LocalProjectDevelopmentOptions } from "./local-project/contracts.js";

export { VIRTUAL_DEFINITIONS_ID } from "./definitions/virtual-source.js";
export type {
  StyleHintDiagnostic,
  StyleHintSnapshot,
  StyleHintSource,
  StyleSourceHint,
} from "./styles/contracts.js";
export { VIRTUAL_STYLE_HINTS_ID } from "./styles/virtual-source.js";

import {componentService, type DancingAIServiceOptions} from './component-service.js';
export type {DancingAIServiceOptions} from './component-service.js';
import { createVitePlugin } from "./lifecycle/vite-plugin.js";
import type { DebugToolsPluginOptions } from "./plugin-options.js";

export type { DebugToolsPluginOptions } from "./plugin-options.js";

/**
 * Adds development-only JSX identity and Hook source instrumentation, then strips
 * every reserved annotation in builds. Generated debug virtual sources never resolve
 * outside the development serve lifecycle.
 */
export function debugToolsPlugin(options: DebugToolsPluginOptions = {}): Plugin {
  return createVitePlugin(options);
}

/** @aiPurpose Instrument an application for the DancingAI React component. @aiUsage Pair with <DancingAI />; includeInBuild explicitly enables inspectable bundles. */
export interface DancingAIOptions {
  /** Source identity and instrumentation may cover workspace sources outside the Vite application. */
  sourceRoot?: DebugToolsPluginOptions['sourceRoot'];
  include?: DebugToolsPluginOptions['include'];
  exclude?: DebugToolsPluginOptions['exclude'];
  endpoint?: string;
  /** Match the project identity of a separately hosted local Runtime service. */
  projectId?: string;
  /** Module default-exporting a synchronous public store/QueryClient context provider. */
  adapterContextEntry?: DebugToolsPluginOptions['adapterContextEntry'];
  includeInBuild?: boolean;
  /** Embed API, local Runtime and Workbench on the application's existing private-network server. */
  service?: true | DancingAIServiceOptions;
}
export function dancingAI(options: DancingAIOptions & {service: true | DancingAIServiceOptions}): Plugin[];
export function dancingAI(options?: DancingAIOptions & {service?: never}): Plugin;
export function dancingAI(options: DancingAIOptions = {}): Plugin | Plugin[] {
  const {service, sourceRoot, include, exclude, adapterContextEntry, ...runtime} = options;
  const instrumentation = {...(adapterContextEntry === undefined ? {} : {adapterContextEntry}), ...(sourceRoot === undefined ? {} : {sourceRoot}), ...(include === undefined ? {} : {include}), ...(exclude === undefined ? {} : {exclude})};
  if (!service) return createVitePlugin({...instrumentation, componentRuntime: runtime});
  const config = service === true ? {} : service;
  const endpoint = (config.basePath ?? '/dancingai/').replace(/\/?$/, '/');
  if (runtime.projectId !== undefined && runtime.projectId !== (config.projectId ?? 'local'))
    throw new TypeError('Embedded DancingAI owns projectId; configure service.projectId instead.');
  if (runtime.endpoint !== undefined && runtime.endpoint !== endpoint)
    throw new TypeError('Embedded DancingAI owns endpoint; configure service.basePath instead.');
  return [componentService(config, sourceRoot), createVitePlugin({...instrumentation, componentRuntime: {...runtime, endpoint, projectId: config.projectId ?? 'local'}})];
}

export type {
  TrustedClientBinding,
  TrustedClientBrokerOptions,
  TrustedClientDocumentRequest,
} from "./trusted-host/client-broker.js";
export { createTrustedClientBroker } from "./trusted-host/client-broker.js";
export type {
  TrustedDevelopmentBinding,
  TrustedDevelopmentDocumentRequest,
  TrustedDevelopmentHostOptions,
  TrustedDevelopmentTicketRequest,
} from "./trusted-host/contracts.js";
export type {
  TrustedExtensionBrokerOptions,
  TrustedExtensionInstanceRequest,
} from "./trusted-host/extension-broker.js";
export { createTrustedExtensionBroker } from "./trusted-host/extension-broker.js";
export type {
  ServerTicketIssuer,
  ServerTicketIssuerOptions,
  ServerTicketRequest,
} from "./trusted-host/server-ticket-issuer.js";
export { createServerTicketIssuer } from "./trusted-host/server-ticket-issuer.js";

export type { ReviewPageHostMount, ReviewPageHostOptions } from "./page-host/contracts.js";

export { createRemoteDevelopmentHost, readRemoteDevelopmentConfiguration } from "./trusted-host/remote-development.js";
export type { RemoteDevelopmentConfiguration, RemoteDevelopmentHostOptions } from "./trusted-host/remote-development.js";
export { approveRemoteDevelopmentDocument, requestRemoteDevelopmentApproval } from "./trusted-host/document-approval.js";
export type { PendingDevelopmentDocument } from "./trusted-host/document-approval.js";

export {createDevelopmentLanHost, type DevelopmentLanHostOptions} from './local-project/lan-host.js';

export {objectSources, type ObjectSourcesOptions} from './object-sources.js';
