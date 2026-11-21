/** Native Source text operations; configured source IDs never accept browser-supplied system paths. */
import {oc, type ContractRouterClient} from '@orpc/contract';
import {z} from 'zod';
import type {ServiceMeta} from '@dancingai/service-contract';

export const SOURCE_TEXT_MAX_BYTES = 1024 * 1024;
export const SOURCE_FILES_PREFIX = '/api/workbench/source-files';
/** Canonical source-relative spelling; hidden/private directories and dependency trees are outside this capability. */
export function isSourcePath(value: string): boolean {
  return value.length > 0 && value.length <= 4096 && !/[\\\x00-\x1f\x7f#?]/.test(value) && value.split('/').every(part => !!part && !part.startsWith('.') && part !== 'node_modules');
}
const identity = z.string().min(1).max(256), sourceId = z.string().regex(/^[a-z][a-z0-9-]{0,63}$/);
const path = z.string().refine(isSourcePath, 'Use a canonical visible source-relative path');
const scope = z.strictObject({instanceId: identity, sourceId});
const selected = scope.extend({path});
const version = z.string().regex(/^sha256:[a-f0-9]{64}$/);
const utf8 = new TextEncoder();
const content = z.string().max(SOURCE_TEXT_MAX_BYTES).refine(value => !value.includes('\0') && utf8.encode(value).byteLength <= SOURCE_TEXT_MAX_BYTES && new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(utf8.encode(value)) === value, 'Expected unchanged UTF-8 text without NUL, at most 1 MiB');
/** Portable feedback evidence; current filesystem observations do not establish build identity. */
export const sourceSnapshotSchema = z.strictObject({
  format: z.literal('dancingai-source-snapshot/1'), basis: z.literal('current-filesystem'), buildMatch: z.literal('unverified'),
  files: z.array(z.strictObject({instanceId: identity, sourceId, path, content, version, digest: version.optional(), capturedAt: z.iso.datetime().optional()})).max(4),
  gaps: z.array(z.strictObject({path: z.string().max(4096).optional(), message: z.string()})),
});
export type SourceSnapshot = z.output<typeof sourceSnapshotSchema>;
const saveInput = selected.extend({requestId: identity, expectedVersion: version, content});
const unavailable = z.strictObject({state: z.literal('unavailable'), message: z.string()});
const saveResult = z.discriminatedUnion('state', [
  z.strictObject({state: z.literal('saved'), originalRequest: saveInput, version}),
  z.strictObject({state: z.literal('conflict'), effect: z.literal('none'), originalRequest: saveInput, currentVersion: version}),
  z.strictObject({state: z.literal('refused'), effect: z.literal('none'), originalRequest: saveInput, message: z.string()}),
  z.strictObject({state: z.literal('unknown'), originalRequest: saveInput}),
]);
const operation = oc.$meta<ServiceMeta>({}).meta({cli: false, projectionNotes: [
  {direction: 'input', path: '$', message: 'Canonical Source paths and unchanged UTF-8/NUL/1 MiB byte constraints are enforced by executable validation; projected schemas do not express all refinements. Source identity, permissions, existence, symlinks and original version are checked by the provider.'},
  {direction: 'output', path: '$', message: 'Text is unchanged UTF-8, without NUL and at most 1 MiB. Saved receipts are scoped to one host instance; missing receipts never authorize replay. Version checks do not lock external filesystem writers.'},
]});
/** Source lanes serialize this provider's writes. Version checks detect observed changes; external editors are not locked between the last check and rename. */
export const sourceFilesContract = {
  discover: operation.meta({effect: 'read', description: 'Discover the current host generation and configured Source identities without system paths.'}).input(z.strictObject({})).output(z.strictObject({instanceId: identity, sources: z.array(z.strictObject({id: sourceId, writable: z.boolean()}))})),
  list: operation.meta({effect: 'read', description: 'List up to 500 immediate visible regular files/directories in one configured Source, without following symlinks.'}).input(scope.extend({directory: z.union([z.literal('.'), path])})).output(z.union([
    z.strictObject({state: z.literal('available'), entries: z.array(z.strictObject({path, name: z.string(), kind: z.enum(['file', 'directory'])})), complete: z.boolean()}), unavailable,
  ])),
  read: operation.meta({effect: 'read', description: 'Read one regular UTF-8 file with a version token; binary, linked, oversized and changing files remain unavailable.'}).input(selected).output(z.union([
    z.strictObject({state: z.literal('available'), content, version, writable: z.boolean(), digest: version.optional(), capturedAt: z.iso.datetime().optional()}), unavailable,
  ])),
  save: operation.meta({effect: 'write', requestIdentity: 'requestId', description: 'Replace one existing writable Source text file after comparing its original version. Conflict/refusal has no effect; unknown freezes the original input.'}).input(saveInput).output(saveResult),
  lookupSave: operation.meta({effect: 'read', description: 'Observe the same host instance and Source request receipt without dispatch. A missing receipt never authorizes replay.'}).input(scope.extend({requestId: identity})).output(z.discriminatedUnion('state', [
    z.strictObject({state: z.literal('found'), result: saveResult}), z.strictObject({state: z.literal('not-found')}), unavailable,
  ])),
};
export type SourceFilesClient = ContractRouterClient<typeof sourceFilesContract>;
export type SourceFileSaveInput = z.input<typeof saveInput>;
export type SourceFileSaveResult = z.output<typeof saveResult>;
