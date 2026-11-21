/** Listener-free Context binding; hosts own the borrowed Resource provider. */
import type {ContextResources, ContextUploadAccess} from '@dancingai/inspection-contracts/context';
import type {HostBinding} from '../host.js';
export type ContextHostBinding = HostBinding & {allowsOrigin(origin: string): boolean; authorize(request: import('node:http').IncomingMessage): Promise<boolean>};
export type ContextBindingOptions = {resources: ContextResources; directory: string; publicOrigin?: string; endpoint?: string; allowedOrigins?: readonly string[]; authorize?: (request: import('node:http').IncomingMessage) => Promise<boolean>;
  selectStorage?: (request: import('node:http').IncomingMessage) => Promise<{resources: ContextResources; uploads: ContextUploadAccess} | undefined>};
export type LocalContextOptions = {rootDirectory: string; directory: string; publicOrigin?: string; endpoint?: string; allowedOrigins?: readonly string[]; authorize?: (request: import('node:http').IncomingMessage) => Promise<boolean>};
export {createContextBinding} from './binding.js';
