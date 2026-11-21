/** @aiPurpose Resolve one explicit workspace/configuration and effective placement rules without initialization or hidden defaults. */
import {lstat, realpath} from "node:fs/promises";
import {dirname, isAbsolute, join, posix, relative, resolve} from "node:path";
import {isFeedbackRef} from "../../model/model/index.js";
import type {JsonObject, JsonValue} from "../../model/model/index.js";
import {FileFeedbackError} from "./contracts.js";
import type {FileFeedbackLocation, FileFeedbackPlacement, FileFeedbackScope, FileFeedbackWorkspace, FileWorkspaceInput} from "./contracts.js";
import {parseFileFeedbackYaml} from "./codec.js";
import {checkedFile, fileErrorCode, readCurrentText} from "./files.js";
import {checkedAddress, fileFeedbackPath} from "./paths.js";

const defaults: FileFeedbackPlacement = {base: "target-directory", directory: ".icomments", filename_prefix: "", format: "auto", markdown_threshold: 500};
const defaultLocations: FileFeedbackLocation[] = [{directory: ".icomments", filename_prefix: ""}, {directory: ".", filename_prefix: ".icomment-"}];
const bad = (message: string, path?: string) => new FileFeedbackError("invalid_configuration", message, path);
function object(value: unknown, label: string): JsonObject {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw bad(`${label} must be a mapping.`);
  return value as JsonObject;
}
function keys(value: JsonObject, allowed: string[], label: string): void {
  const unknown = Object.keys(value).find(key => !allowed.includes(key));
  if (unknown) throw bad(`Unknown ${label} field: ${unknown}.`);
}
function location(value: unknown): FileFeedbackLocation {
  const item = object(value, "location");
  keys(item, ["directory", "filename_prefix"], "location");
  if (typeof item.directory !== "string" || typeof item.filename_prefix !== "string") throw bad("Location requires directory and filename_prefix strings.");
  checkedAddress(item.directory, true);
  if (item.filename_prefix && (item.filename_prefix.includes("/") || !isFeedbackRef(item.filename_prefix))) throw bad("filename_prefix must be a single valid filename prefix.");
  if (item.directory === "." && (!item.filename_prefix.startsWith(".") || item.filename_prefix.length < 2)) throw bad("directory: . requires a nonempty hidden filename prefix.");
  return {directory: item.directory, filename_prefix: item.filename_prefix};
}
function placement(value: unknown, base: FileFeedbackPlacement): FileFeedbackPlacement {
  const input = value === undefined ? {} : object(value, "placement");
  keys(input, ["base", "directory", "filename_prefix", "format", "markdown_threshold"], "placement");
  const result = {...base, ...input};
  if (result.base !== "target-directory" && result.base !== "scope-directory") throw bad("placement.base must be target-directory or scope-directory.");
  if (result.format !== "auto" && result.format !== "markdown" && result.format !== "yaml") throw bad("placement.format must be auto, markdown or yaml.");
  if (result.markdown_threshold !== undefined && (!Number.isSafeInteger(result.markdown_threshold) || result.markdown_threshold < 0)) throw bad('markdown_threshold must be a nonnegative integer.');
  const selected = location({directory: result.directory, filename_prefix: result.filename_prefix});
  return {base: result.base, format: result.format, markdown_threshold: result.markdown_threshold, ...selected};
}
function resource(value: unknown, base: string): string {
  if (typeof value !== "string" || value !== "." && !isFeedbackRef(value)) throw bad("Configuration paths must be local resource paths.");
  const result = posix.normalize(posix.join(base, value)).replace(/\/$/, "") || ".";
  return checkedAddress(result, true);
}
function scope(value: unknown, base: string): FileFeedbackScope {
  if (value === undefined) return {include: ["."], exclude: [], ignore: "standard"};
  const input = object(value, "scan");
  keys(input, ["include", "exclude", "ignore"], "scan");
  if (!Array.isArray(input.include) || !input.include.length || !Array.isArray(input.exclude)) throw bad("scan requires a nonempty include array and an exclude array.");
  if (input.ignore !== undefined && input.ignore !== "standard" && input.ignore !== "none") throw bad("scan.ignore must be standard or none.");
  return {include: [...new Set(input.include.map(path => resource(path, base)))], exclude: [...new Set(input.exclude.map(path => resource(path, base)))], ignore: input.ignore ?? "standard"};
}
async function directory(path: string): Promise<string> {
  if (typeof path !== "string" || !isAbsolute(path)) throw bad("Host directory paths must be absolute.", path);
  const physical = await realpath(path);
  if (!(await lstat(physical)).isDirectory()) throw bad("Expected an existing workspace directory.", path);
  return physical;
}
async function found(path: string): Promise<boolean> {
  const stat = await lstat(path).catch(error => {if (fileErrorCode(error) === "ENOENT") return undefined; throw error;});
  if (!stat) return false;
  if (!stat.isFile() || stat.isSymbolicLink()) throw bad("Configuration must be a regular file, not a symlink.", path);
  return true;
}
async function nearest(cwd: string): Promise<string | undefined> {
  let current = cwd;
  for (;;) {
    const path = join(current, ".icomment.yaml");
    if (await found(path)) return path;
    const parent = dirname(current);
    if (parent === current) return undefined;
    current = parent;
  }
}

/** @aiPurpose Resolve one configuration, workspace and creation policy without writing files. @aiUsage Explicit root prevents ancestor discovery; runtime overrides win after the deepest rule. */
export async function resolveFileFeedbackWorkspace(input: FileWorkspaceInput): Promise<FileFeedbackWorkspace> {
  try {
    if (!input || typeof input !== "object") throw bad("Expected explicit workspace input.");
    const cwd = await directory(input.cwd);
    if (input.configFile !== undefined && input.configFile !== false && (typeof input.configFile !== "string" || !isAbsolute(input.configFile))) throw bad("configFile must be an absolute path or false.");
    let root = input.workspaceRoot === undefined ? undefined : await directory(input.workspaceRoot);
    let configFile: string | undefined;
    if (typeof input.configFile === "string") {
      if (!await found(input.configFile)) throw bad("Explicit configuration does not exist.", input.configFile);
      if (!root) root = await directory(dirname(input.configFile));
      configFile = resolve(input.configFile);
    } else if (input.configFile !== false) {
      configFile = root ? await found(join(root, ".icomment.yaml")) ? join(root, ".icomment.yaml") : undefined : await nearest(cwd);
      if (configFile && !root) root = dirname(configFile);
    }
    root ??= cwd;
    const rootAlias = resolve(input.workspaceRoot ?? (typeof input.configFile === "string" ? dirname(input.configFile) : resolve(input.cwd, relative(cwd, root))));
    const rootContext = {root, rootAlias} as FileFeedbackWorkspace;
    let config: JsonObject = {}, configBase = ".";
    if (configFile) {
      const address = fileFeedbackPath(rootContext, configFile);
      configFile = await checkedFile(root, address);
      configBase = posix.dirname(address);
      config = parseFileFeedbackYaml(await readCurrentText(configFile));
      keys(config, ["schema", "placement", "rules", "scan", "discovery"], "workspace");
      if (config.schema !== "icomment-workspace") throw bad("Configuration schema must be icomment-workspace.", configFile);
    }
    return configuredWorkspace({root, rootAlias, configFile}, config, configBase, input);
  } catch (error) {
    if (error instanceof FileFeedbackError) throw error;
    throw bad(error instanceof Error ? error.message : "Cannot resolve workspace.", typeof input?.configFile === "string" ? input.configFile : input?.workspaceRoot ?? input?.cwd);
  }
}

/** @aiPurpose Apply the same pure configuration rules to disk reads and prospective edits. @aiUsage Internal callers validate the selected root and parse YAML before normalization. */
export function configuredWorkspace(
  {root, rootAlias, configFile}: {root: string; rootAlias?: string; configFile?: string},
  config: JsonObject, configBase: string, input: Pick<FileWorkspaceInput, "placement" | "scan"> = {},
): FileFeedbackWorkspace {
  if (configFile || Object.keys(config).length) {
    keys(config, ["schema", "placement", "rules", "scan", "discovery"], "workspace");
    if (config.schema !== "icomment-workspace") throw bad("Configuration schema must be icomment-workspace.", configFile);
  }
  const basePlacement = placement(config.placement, defaults);
  const effective = placement(input.placement, basePlacement);
  if (config.rules !== undefined && !Array.isArray(config.rules)) throw bad("rules must be an array.", configFile);
  const seen = new Set<string>();
  const rules = (config.rules as JsonValue[] | undefined ?? []).map(value => {
    const rule = object(value, "rule"); keys(rule, ["scope", "placement"], "rule");
    const path = resource(rule.scope, configBase);
    if (seen.has(path)) throw bad(`Duplicate rule scope: ${path}.`, configFile);
    seen.add(path);
    return {scope: path, placement: placement(input.placement, placement(rule.placement, basePlacement))};
  });
  let additional: FileFeedbackLocation[] = [];
  if (config.discovery !== undefined) {
    const discovery = object(config.discovery, "discovery"); keys(discovery, ["locations"], "discovery");
    if (!Array.isArray(discovery.locations)) throw bad("discovery.locations must be an array.");
    additional = discovery.locations.map(location);
  }
  const allLocations = [...defaultLocations, basePlacement, effective, ...rules.map(rule => rule.placement), ...additional];
  const locations = [...new Map(allLocations.map(item => {
    const selected = {directory: item.directory, filename_prefix: item.filename_prefix};
    return [JSON.stringify(selected), selected];
  })).values()];
  return {root, ...(rootAlias && rootAlias !== root ? {rootAlias} : {}), ...(configFile ? {configFile} : {}), placement: effective, rules,
    scan: input.scan === undefined ? scope(config.scan, configBase) : scope(input.scan, "."), locations};
}
