/** @aiPurpose Calculate current-file addresses and diagnostic naming conventions independently of filesystem effects. */
import {isAbsolute, posix, relative, resolve, sep} from "node:path";
import {isFeedbackAddress, currentRecordLocation} from "../../model/model/index.js";
import {FileFeedbackError} from "./contracts.js";
import type {FileFeedbackAddressInput, FileFeedbackFormat, FileFeedbackLocation, FileFeedbackSiblingInput, FileFeedbackWorkspace} from "./contracts.js";

const extensions = new Set([".md", ".markdown", ".yaml", ".yml"]);
const within = (path: string, root: string) => root === "." || path === root || path.startsWith(`${root}/`);

/** @aiPurpose Validate a canonical local resource path. @aiUsage This checks syntax only; pass directory=true to allow the workspace root. */
export function checkedAddress(address: string, directory = false): string {
  if (!(directory && address === ".") && (!isFeedbackAddress(address) || address.includes("#"))) throw new FileFeedbackError("invalid_path", "Expected a normalized workspace-relative path.", address);
  return address;
}
/** @aiPurpose Validate an explicitly selected record file address. @aiUsage Unknown carrier extensions are never silently parsed as Markdown. */
export function checkedRecordAddress(address: string): string {
  checkedAddress(address);
  if (!extensions.has(posix.extname(address).toLowerCase())) throw new FileFeedbackError("unsupported_format", "Expected .md, .markdown, .yaml or .yml.", address);
  return address;
}
function stem(name: string): string {
  checkedAddress(name);
  if (name.includes("/")) throw new FileFeedbackError("invalid_name", "The filename stem must be one path segment.", name);
  return name;
}
function extension(format: FileFeedbackFormat): string {
  if (format !== "markdown" && format !== "yaml") throw new FileFeedbackError("invalid_format", "Expected markdown or yaml.");
  return format === "markdown" ? ".md" : ".yaml";
}
function locationMatches(location: FileFeedbackLocation, address: string): boolean {
  const parent = posix.dirname(address);
  const carrierParent = posix.basename(parent) === 'resources' ? posix.dirname(parent) : parent;
  return (location.directory === "." || carrierParent === location.directory || carrierParent.endsWith(`/${location.directory}`)) && (posix.basename(address).startsWith(location.filename_prefix) || location.directory !== '.' && carrierParent !== parent);
}

/** @aiPurpose Convert a host-selected absolute path to the workspace's logical address. @aiUsage This is lexical containment only; actual I/O separately rejects symlink components. */
export function fileFeedbackPath(workspace: FileFeedbackWorkspace, absolutePath: string): string {
  if (!isAbsolute(absolutePath)) throw new FileFeedbackError("invalid_path", "Expected an absolute host path.", absolutePath);
  const outside = (path: string) => path === ".." || path.startsWith(`..${sep}`) || isAbsolute(path);
  let path = relative(workspace.root, resolve(absolutePath));
  if (outside(path) && workspace.rootAlias) path = relative(workspace.rootAlias, resolve(absolutePath));
  if (outside(path)) throw new FileFeedbackError("outside_workspace", "Path is outside the selected workspace.", absolutePath);
  return checkedAddress(path.split(sep).join("/") || ".", true);
}

/** @aiPurpose Calculate a new record's address using the deepest placement rule. @aiUsage No files, directories or names are reserved; create reports collisions separately. */
export function fileFeedbackAddress(workspace: FileFeedbackWorkspace, input: FileFeedbackAddressInput): string {
  const directory = checkedAddress(input.directory, true);
  const rule = workspace.rules.filter(rule => within(directory, rule.scope)).sort((a, b) => b.scope.split("/").length - a.scope.split("/").length || b.scope.length - a.scope.length)[0];
  const placement = rule?.placement ?? workspace.placement;
  const base = placement.base === "scope-directory" ? rule?.scope ?? "." : directory;
  const format = input.format ?? placement.format;
  if (input.content !== undefined && (format === 'yaml' || format === 'auto' && shortContent(input.content, placement.markdown_threshold))) return `${posix.join(base, placement.directory, placement.filename_prefix + 'comments.yaml')}#comments/${recordKey(input.name)}`;
  return checkedRecordAddress(posix.join(base, placement.directory, `${placement.filename_prefix}${stem(input.name)}${extension(format === "auto" ? input.content === undefined ? "yaml" : "markdown" : format)}`));
}

/** @aiPurpose Resolve full record addresses or directory-local c100/#c100/directory/#c100 shorthand. @aiUsage Full paths and explicit directory prefixes are workspace-relative; bare keys use directory (default dot). Only the selected default YAML collection is used, never a tree search; this does not read or establish existence. */
export function resolveFileFeedbackAddress(workspace: FileFeedbackWorkspace, input: string, directory = '.'): string {
  checkedAddress(directory, true);
  const short = /^(?:([^#]+)\/#|#)?(c[0-9]+)$/.exec(input);
  if (short) {
    const anchor = short[1] === undefined ? directory : checkedAddress(short[1] || '.', true);
    return fileFeedbackAddress(workspace, {directory: anchor, name: short[2]!, content: '', format: 'yaml'});
  }
  const location = currentRecordLocation(input);
  checkedRecordAddress(location.file);
  return input;
}

/** @aiPurpose Identify the directory that owns a carrier for storage queries. @aiUsage Configured placement/discovery directories are stripped once; arbitrary known-schema files belong to their physical parent. Target references never affect storage ownership. */
export function fileFeedbackDirectory(workspace: FileFeedbackWorkspace, address: string): string {
  const file = checkedAddress(currentRecordLocation(address).file), parent = posix.dirname(file);
  const location = workspace.locations.filter(item => locationMatches(item, file)).sort((a, b) => b.directory.length - a.directory.length)[0];
  const carrierParent = location && posix.basename(parent) === 'resources' ? posix.dirname(parent) : parent;
  return !location || location.directory === '.' ? carrierParent : carrierParent === location.directory ? '.' : carrierParent.slice(0, -(location.directory.length + 1));
}

/** @aiPurpose Encode a canonical workspace address as a durable carrier-relative reference. @aiUsage Use after selecting the actual carrier; target dot means the workspace directory. Selecting a broader workspace then preserves the physical relationship. This pure function grants no I/O access. */
export function fileFeedbackRef(carrier: string, target: string): string {
  const owner = currentRecordLocation(carrier), location = currentRecordLocation(target);
  checkedRecordAddress(owner.file);
  checkedAddress(location.file, true);
  const relativePath = posix.relative(posix.dirname(owner.file), location.file);
  const path = !relativePath ? './' : relativePath === '..' || relativePath.endsWith('/..') ? relativePath + '/' : relativePath.startsWith('../') ? relativePath : './' + relativePath;
  return path + (location.field.length ? '#' + location.field.join('/') : '');
}

/** @aiPurpose Calculate a sibling address using its actual parent, prefix and carrier. @aiUsage Never applies placement.directory again; explicit format selects a new canonical extension. */
export function fileFeedbackSiblingAddress(workspace: FileFeedbackWorkspace, input: FileFeedbackSiblingInput): string {
  const sibling = checkedRecordAddress(currentRecordLocation(input.sibling).file);
  const location = workspace.locations.filter(location => locationMatches(location, sibling)).sort((a, b) => b.filename_prefix.length - a.filename_prefix.length)[0];
  const placement = workspace.rules.filter(rule => within(sibling, rule.scope)).sort((a, b) => b.scope.length - a.scope.length)[0]?.placement ?? workspace.placement;
  const format = input.format ?? placement.format;
  if ((format === 'auto' && input.content !== undefined && shortContent(input.content, placement.markdown_threshold)) || format === 'yaml' && input.content !== undefined) {
    const field = currentRecordLocation(input.sibling).field;
    const owner = field[0] === 'comments' ? field.slice(0, 2) : [];
    return `${sibling}#${[...owner, 'replies', recordKey(input.name)].join('/')}`;
  }
  const suffix = format === 'auto' ? input.content === undefined ? posix.extname(sibling) : '.md' : extension(format);
  return checkedRecordAddress(posix.join(posix.dirname(sibling), `${location?.filename_prefix ?? ""}${stem(input.name)}${suffix}`));
}

/** @aiPurpose Identify likely Feedback files whose malformed content needs a local diagnostic. @aiUsage This never excludes valid known-schema records stored in other locations. */
export function isFileFeedbackCandidate(workspace: FileFeedbackWorkspace, address: string): boolean {
  if (!isFeedbackAddress(address) || !extensions.has(posix.extname(address).toLowerCase())) return false;
  return workspace.locations.some(location => locationMatches(location, address));
}

function recordKey(name: string): string {
  if (!/^[A-Za-z0-9_-]+$/.test(name)) throw new FileFeedbackError('invalid_name', 'Embedded record keys use letters, digits, underscore or hyphen.', name);
  return name;
}
function shortContent(content: string, threshold = 500): boolean {
  let count = 0;
  for (const item of new Intl.Segmenter('zh', {granularity: 'word'}).segment(content)) if (item.isWordLike && ++count > threshold) return false;
  return true;
}
