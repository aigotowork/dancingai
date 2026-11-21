/** @aiPurpose Validate deployment-owned current directory configuration before process acquisition. */
import {readFile, realpath, stat} from 'node:fs/promises';
import {isAbsolute} from 'node:path';
import type {BrowserHostOptions} from '../shared-contracts.js';
import type {NativeFileProfile} from './contracts.js';
import {fileProfiles} from './protocol.js';
import {record} from '../validation.js';
import {validateTransportLimits} from '../transport.js';
/** @aiPurpose Configure file roots without Project, Actor or journal initialization. @aiUsage Existing roots are canonical physical paths; local .icomment.yaml is deliberately not discovered. */
export type NativeFileConfiguration = Pick<BrowserHostOptions, 'extensionId' | 'limits' | 'transport'> & {
  schemaVersion: 'harness.native-files/1'; runtimeExecutable: string; profiles: ReadonlyArray<NativeFileProfile>;
};
/** @aiPurpose Snapshot one explicit deployment configuration. @aiUsage Unknown fields fail before file acquisition. */
export function validateNativeFileConfiguration(raw: unknown): NativeFileConfiguration {
  const value = record(raw, ['schemaVersion', 'runtimeExecutable', 'extensionId', 'limits', 'transport', 'profiles']);
  if (value.schemaVersion !== 'harness.native-files/1' || typeof value.runtimeExecutable !== 'string' || !isAbsolute(value.runtimeExecutable) || typeof value.extensionId !== 'string' || !/^[a-p]{32}$/.test(value.extensionId)) throw new TypeError('Invalid native current configuration');
  const limits = Object.freeze({...record(value.limits, ['maxMetadataBytes', 'maxBinaryBytes', 'maxInFlight', 'requestTimeoutMs', 'closeTimeoutMs'])}) as unknown as NativeFileConfiguration['limits'];
  const transport = validateTransportLimits(value.transport as NativeFileConfiguration['transport'], limits);
  const profiles = fileProfiles(value.profiles);
  if (profiles.some(profile => !isAbsolute(profile.target.workspaceRoot))) throw new TypeError('Current root must be absolute');
  return Object.freeze({schemaVersion: 'harness.native-files/1', runtimeExecutable: value.runtimeExecutable, extensionId: value.extensionId, limits, transport, profiles});
}
/** @aiPurpose Admit only the original standalone Node24 executable and exact extension. @aiUsage Launcher supplies config; page input cannot choose it. */
export async function readNativeFileConfiguration(path: string, origin: string): Promise<NativeFileConfiguration> {
  if (!isAbsolute(path) || path.includes('\0')) throw new TypeError('Absolute native configuration required');
  const info = await stat(path);
  if (!info.isFile() || info.size > 1048576) throw new TypeError('Finite regular native configuration required');
  const config = validateNativeFileConfiguration(JSON.parse(await readFile(path, 'utf8')));
  if (origin !== `chrome-extension://${config.extensionId}/`) throw new TypeError('Native extension origin differs');
  if (!/^24\.(?:2[1-9]|[3-9]\d|\d{3,})\.\d+$/.test(process.versions.node) || process.versions.electron || await realpath(config.runtimeExecutable) !== await realpath(process.execPath)) throw new TypeError('Explicit standalone Node24 runtime differs');
  return config;
}
