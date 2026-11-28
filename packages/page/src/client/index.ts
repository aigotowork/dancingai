/** @aiPurpose Expose native page capability contracts and typed discovery of the existing same-Document client. */
export {pageCapabilityContract, pageRuntimeContract} from './contract.js';
export type {PageCapabilityClient, PageTarget} from './contract.js';
export {createPageCapabilityHost} from './host.js';
export type {PageCapabilityHost, PageCapabilityHostOptions, PageCapabilityEvent} from './host.js';
export {getDancingaiPageClient} from './publication.js';
export type {DancingaiPageClient} from './publication.js';
export {objectContract, objectHandleSchema, objectSourceRefSchema, objectImageSchema} from './objects/contract.js';
export type {ObjectClient, ObjectHandle, ObjectSourceRef, ObjectSource, ObjectDescriptor, ObjectImage} from './objects/contract.js';
export type {BrowserAgentDiscovery, BrowserPageDiscovery} from '@dancingai/inspection/objects/browser';
