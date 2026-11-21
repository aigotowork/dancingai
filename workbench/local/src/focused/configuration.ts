/** @aiPurpose Resolve explicit current roots, historical copies and original intents before service acquisition. */
import {parseArgs} from 'node:util';
import {isAbsolute} from 'node:path';
import {readFile, stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {configuredSources} from '../source-configuration.js';
import type {WorkbenchSource} from '../source-configuration.js';
import {loadFocusedAssets} from './assets.js';
import type {FocusedFeedbackOptions} from './index.js';
const names = {config: 'ICOMMENT_WORKBENCH_CONFIG', roots: 'ICOMMENT_WORKBENCH_ROOTS', history: 'ICOMMENT_WORKBENCH_HISTORY', recovery: 'ICOMMENT_WORKBENCH_RECOVERY', port: 'ICOMMENT_WORKBENCH_PORT', ui: 'ICOMMENT_WORKBENCH_UI'} as const;
type Overrides = Partial<Record<Exclude<keyof typeof names, 'config'>, string>>;
export type WorkbenchLaunch = {configPath: string; overrides: Overrides};
export type WorkbenchConfiguration = FocusedFeedbackOptions & {ui: string};
export const WORKBENCH_HELP = `DancingAI Workbench — Current file feedback and read-only original history.
Usage: pnpm workbench --config /absolute/focused.json [options]
--config FILE  Explicit JSON configuration; ICOMMENT_WORKBENCH_CONFIG.
--roots JSON   Current root array; ICOMMENT_WORKBENCH_ROOTS.
--history JSON Original copy/source array; ICOMMENT_WORKBENCH_HISTORY.
--recovery JSON Original intent source array; ICOMMENT_WORKBENCH_RECOVERY.
--ui DIR       Absolute built UI directory; ICOMMENT_WORKBENCH_UI.
--port PORT    Loopback port 0–65535 (0: allocated); ICOMMENT_WORKBENCH_PORT.
--help         Print without config or provider effects.
Order: configuration < ENV < explicit CLI; arrays replace. No config discovery.
Config selects roots or version:1 sources; history/recovery default to []. UI defaults to the root-built local Workbench.
Example: {"roots":[{"directory":"/absolute/workspace"}],"history":[],"port":0,"ui":"/absolute/ui/dist"}
Old icomment.local/1, --session and --journal are not launch inputs.
Select original copies/intents explicitly; original addresses remain readable.
See workbench/README.md.`;
export function parseWorkbenchLaunch(args: readonly string[], env: Readonly<Record<string, string | undefined>> = process.env): WorkbenchLaunch | {help: true} {
  const parsed = parseArgs({args: [...args], strict: true, allowPositionals: false, options: {help: {type: 'boolean'}, config: {type: 'string'}, roots: {type: 'string'}, history: {type: 'string'}, recovery: {type: 'string'}, port: {type: 'string'}, ui: {type: 'string'}}});
  if (parsed.values.help) return {help: true};
  const configPath = parsed.values.config ?? env[names.config] ?? env.ICOMMENT_FOCUSED_CONFIG;
  if (!configPath || !isAbsolute(configPath)) throw new TypeError('Select --config /absolute/focused.json (or ICOMMENT_WORKBENCH_CONFIG). Run pnpm workbench --help for a complete example.');
  const overrides: Overrides = {};
  for (const key of ['roots', 'history', 'recovery', 'port', 'ui'] as const) {const value = parsed.values[key] ?? env[names[key]]; if (value !== undefined) overrides[key] = value;}
  return {configPath, overrides};
}
export async function readWorkbenchConfiguration(launch: WorkbenchLaunch): Promise<WorkbenchConfiguration> {
  const info = await stat(launch.configPath);
  if (!info.isFile() || info.size > 65536) throw new TypeError('Config must be a JSON file of at most 64 KiB.');
  const input: unknown = JSON.parse(await readFile(launch.configPath, 'utf8'));
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('Expected explicit focused configuration object.');
  const value = {...input} as Record<string, unknown>;
  if ('schema' in value || 'dataDir' in value || 'actor' in value) throw new TypeError('Original icomment.local/1 configuration is retained history, not current launch authority. Select roots/history/recovery explicitly; see --help.');
  for (const [key, override] of Object.entries(launch.overrides)) value[key] = key === 'ui' ? override : JSON.parse(override);
  value.history ??= []; value.recovery ??= []; value.ui ??= fileURLToPath(new URL('../../ui/dist/', import.meta.url)); value.port ??= 0;
  if (value.version !== undefined && value.version !== 1) throw new TypeError('Unsupported source configuration version.');
  if (value.sources !== undefined && !Array.isArray(value.sources)) throw new TypeError('sources must be an array.');
  if (value.sources !== undefined && value.roots !== undefined) throw new TypeError('Select roots or sources, not both.');
  value.roots ??= [];
  if (!Array.isArray(value.roots) || !Array.isArray(value.history) || value.recovery !== undefined && !Array.isArray(value.recovery) || typeof value.ui !== 'string' || !isAbsolute(value.ui) || !Number.isSafeInteger(value.port) || Number(value.port) < 0 || Number(value.port) > 65535) throw new TypeError('Config requires roots/history arrays, absolute ui and port 0–65535; recovery is an optional array. See --help.');
  const sources = await configuredSources(value.roots, value.sources as WorkbenchSource[] | undefined);
  value.roots = sources.map((source, index) => ({...(value.sources === undefined ? (value.roots as Record<string, unknown>[])[index] : {}), directory: source.directory, label: source.label, writable: source.writable}));
  const assets = await loadFocusedAssets(value.ui);
  return {sources, label: typeof value.label === 'string' ? value.label : undefined, roots: value.roots, history: value.history, recovery: value.recovery ?? [], port: value.port, ui: value.ui, assets} as WorkbenchConfiguration;
}
