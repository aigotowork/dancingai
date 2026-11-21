/** @aiPurpose Read, preview and explicitly edit root configuration using the current workspace resolver and YAML nodes. */
import {constants} from 'node:fs';
import {lstat, open, realpath, rename, unlink} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {isAbsolute, join, resolve} from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import {FileFeedbackError} from './contracts.js';
import type {FileFeedbackAddressInput} from './contracts.js';
import type {FileFeedbackConfiguration, FileFeedbackConfigurationChange, FileFeedbackConfigurationPreview} from './configuration-contracts.js';
import {yaml} from './codec.js';
import {checkedFile, readCurrentText, regularFile} from './files.js';
import {checkedAddress, fileFeedbackAddress} from './paths.js';
import {configuredWorkspace} from './workspace.js';

async function location(workspaceRoot: string) {
  if (typeof workspaceRoot !== 'string' || !isAbsolute(workspaceRoot)) throw new FileFeedbackError('invalid_configuration', 'Select an absolute workspace directory.');
  const root = await realpath(workspaceRoot);
  if (!(await lstat(root)).isDirectory()) throw new FileFeedbackError('invalid_configuration', 'Select an existing workspace directory.', workspaceRoot);
  const configFile = await checkedFile(root, '.icomment.yaml');
  return {root, rootAlias: resolve(workspaceRoot), configFile};
}
async function read(selected: Awaited<ReturnType<typeof location>>) {
  const stat = await regularFile(selected.configFile, true);
  const source = stat ? await readCurrentText(selected.configFile) : undefined;
  const parsed = yaml(source ?? 'schema: icomment-workspace\n');
  const workspace = configuredWorkspace({...selected, configFile: stat ? selected.configFile : undefined}, parsed.value, '.');
  return {source, parsed, workspace, stat};
}
async function edited(workspaceRoot: string, change: FileFeedbackConfigurationChange) {
  const selected = await location(workspaceRoot);
  const current = await read(selected); // Validate all existing keys before any editing.
  if (!change || typeof change !== 'object' || Object.keys(change).some(key => !['scope', 'placement'].includes(key))) throw new FileFeedbackError('invalid_configuration', 'Expected scope and placement.');
  const scope = checkedAddress(change.scope, true);
  const {document, value, aliased} = current.parsed;
  if (aliased) throw new FileFeedbackError('unsupported_yaml_edit', 'Edit YAML aliases/anchors directly in the configuration file.', selected.configFile);
  if (!change.placement || typeof change.placement !== 'object' || Object.keys(change.placement).some(key => !['base', 'directory', 'filename_prefix', 'format'].includes(key)) || Object.keys(change.placement).length !== 4) throw new FileFeedbackError('invalid_configuration', 'Supply the complete placement.');
  let path: (string | number)[] = ['placement'];
  if (scope !== '.') {
    const rules = value.rules as {scope: string}[] | undefined ?? [];
    const index = current.workspace.rules.findIndex(rule => rule.scope === scope);
    if (index < 0) {
      if (!document.has('rules')) document.set('rules', document.createNode([]));
      document.addIn(['rules'], document.createNode({scope}));
    }
    path = ['rules', index < 0 ? rules.length : index, 'placement'];
  }
  const before = document.toJS({mapAsMap: false});
  for (const [key, value] of Object.entries(change.placement)) document.setIn([...path, key], value);
  const unchanged = current.source !== undefined && isDeepStrictEqual(before, document.toJS({mapAsMap: false}));
  const newline = current.source?.includes('\r\n') ? '\r\n' : '\n';
  const text = unchanged ? current.source! : (current.source?.startsWith('\uFEFF') ? '\uFEFF' : '') + document.toString({lineWidth: 0}).replace(/\r?\n/g, newline);
  const workspace = configuredWorkspace(selected, yaml(text).value, '.');
  return {...selected, ...current, text, workspace};
}

/** @aiPurpose Read actual root configuration or report its repairable diagnostic without creating anything. @aiUsage Invalid roots throw; invalid or unreadable config returns state invalid with the actual path. */
export async function readFileFeedbackConfiguration(workspaceRoot: string): Promise<FileFeedbackConfiguration> {
  const selected = await location(workspaceRoot);
  try {
    const current = await read(selected);
    return {root: selected.root, configFile: selected.configFile, exists: !!current.stat, state: 'valid', workspace: current.workspace};
  } catch (error) {
    return {root: selected.root, configFile: selected.configFile, exists: true, state: 'invalid', diagnostic: error instanceof Error ? error.message : 'Cannot read configuration.'};
  }
}

/** @aiPurpose Preview the same prospective policy/address used after saving, with no writes. @aiUsage An exact subtree rule is upserted; other and deeper rules continue to apply. */
export async function previewFileFeedbackConfiguration(workspaceRoot: string, change: FileFeedbackConfigurationChange, sample: FileFeedbackAddressInput): Promise<FileFeedbackConfigurationPreview> {
  const next = await edited(workspaceRoot, change);
  return {configFile: next.configFile, workspace: next.workspace, sample: {...sample}, address: fileFeedbackAddress(next.workspace, sample)};
}

/** @aiPurpose Save one explicit placement edit while retaining unrelated YAML nodes and comments. @aiUsage Await under single-writer discipline; failures are never permission to replay. No files move; no persistent resource remains. */
export async function updateFileFeedbackConfiguration(workspaceRoot: string, change: FileFeedbackConfigurationChange): Promise<FileFeedbackConfiguration> {
  const next = await edited(workspaceRoot, change);
  if (next.text !== next.source) {
    if (!next.stat) {
      const handle = await open(next.configFile, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o666);
      try {await handle.writeFile(next.text, 'utf8');} finally {await handle.close();}
    } else {
      let temporary: string | undefined = join(next.root, `.icomment-config-${randomBytes(12).toString('hex')}.tmp`);
      try {
        const handle = await open(temporary, 'wx', next.stat.mode & 0o777);
        try {await handle.writeFile(next.text, 'utf8'); await handle.chmod(next.stat.mode & 0o777);} finally {await handle.close();}
        await checkedFile(next.root, '.icomment.yaml');
        await regularFile(next.configFile);
        await rename(temporary, next.configFile);
        temporary = undefined;
      } finally {if (temporary) await unlink(temporary).catch(() => {});}
    }
  }
  return {root: next.root, configFile: next.configFile, exists: true, state: 'valid', workspace: next.workspace};
}
