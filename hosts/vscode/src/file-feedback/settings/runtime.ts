/** @aiPurpose Detect bounded host runtime candidates and validate only explicit User/standard/inherited executable authority. */
import {execFile} from 'node:child_process';
import {constants} from 'node:fs';
import {access, realpath, stat} from 'node:fs/promises';
import {delimiter, isAbsolute, join, relative, resolve, sep} from 'node:path';
import {desktopProcessEnvironment, probeDesktopRuntime} from '../../desktop/runtime-policy.js';

/** @aiPurpose Describe a supported host-installed executable. @aiUsage The host may choose a detected candidate when User configuration is empty; detection never persists it. */
export type ReviewRuntime = {path: string; version: string};
const inside = (root: string, path: string) => {const value = relative(root, path); return value === '' || value !== '..' && !value.startsWith(`..${sep}`) && !isAbsolute(value);};
async function versionOf(path: string, signal?: AbortSignal): Promise<string> {
  return new Promise<string>((accept, reject) => {
    execFile(path, ['--version'], {env: desktopProcessEnvironment(), timeout: 3000, maxBuffer: 4096, encoding: 'utf8', signal, killSignal: 'SIGKILL'},
      (error, stdout) => error ? reject(error) : accept(stdout.trim()));
  });
}

/** @aiPurpose Check finite executable presence and host authority before spending a runtime probe. */
async function executablePath(path: string, projectRoots: readonly string[], signal?: AbortSignal): Promise<string> {
  signal?.throwIfAborted();
  if (!isAbsolute(path) || path.includes('\0')) throw new Error('请选择独立 Node 可执行文件的绝对路径。');
  const canonical = await realpath(path);
  const roots = await Promise.all(projectRoots.map(async root => [resolve(root), await realpath(root).catch(() => resolve(root))]));
  if (roots.flat().some(root => inside(root, resolve(path)) || inside(root, canonical))) throw new Error('不能执行评审范围或项目内提供的运行程序，请选择系统或用户安装的独立 Node。');
  if (!(await stat(canonical)).isFile()) throw new Error('请选择独立 Node 可执行文件。');
  await access(canonical, constants.X_OK);
  signal?.throwIfAborted();
  return canonical;
}
/** @aiPurpose Probe standalone Node under the existing desktop version policy with bounded time and output. @aiUsage Reject paths inside project roots, including symlink aliases; never execute workspace-selected commands. */
export async function inspectReviewRuntime(path: string, projectRoots: readonly string[], signal?: AbortSignal): Promise<ReviewRuntime> {
  const canonical = await executablePath(path, projectRoots, signal);
  let verified: string;
  try {verified = await probeDesktopRuntime(canonical, 3000, signal);}
  catch (error) {
    if (error instanceof TypeError && error.message.includes('standalone Node')) {
      const observed = await versionOf(canonical, signal).catch(() => '版本不可读');
      throw new Error(`检测到 ${observed}；需要独立 Node ≥24.21.0 <25。`);
    }
    throw error;
  }
  const version = await versionOf(verified, signal);
  if (!/^v\d+\.\d+\.\d+$/.test(version)) throw new Error('Node 未返回可识别的版本。');
  return {path: verified, version};
}

/** @aiPurpose Enumerate a finite set of host candidates without recursive disk scanning or project configuration. @aiUsage Check at most 256 standard/inherited PATH locations, then probe at most twelve distinct executable files; missing paths do not consume the probe budget. */
export async function detectReviewRuntimes(projectRoots: readonly string[], signal?: AbortSignal): Promise<ReviewRuntime[]> {
  const executable = process.platform === 'win32' ? 'node.exe' : 'node';
  const standard = process.platform === 'win32'
    ? [process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter((path): path is string => !!path && isAbsolute(path)).map(path => join(path, 'nodejs', executable))
    : ['/opt/homebrew/bin/node', '/usr/local/bin/node', '/usr/bin/node'];
  const inherited = (process.env.PATH ?? '').split(delimiter).filter(path => isAbsolute(path)).map(path => join(path, executable));
  const locations = [...new Set([...standard, ...inherited])].slice(0, 256);
  const candidates = new Map<string, string>();
  for (const path of locations) {
    signal?.throwIfAborted();
    try {const canonical = await executablePath(path, projectRoots, signal); if (!candidates.has(canonical)) candidates.set(canonical, path);} catch {signal?.throwIfAborted();}
    if (candidates.size === 12) break;
  }
  const results = await Promise.all([...candidates.values()].map(path => inspectReviewRuntime(path, projectRoots, signal).catch(() => undefined)));
  signal?.throwIfAborted();
  return [...new Map(results.filter((value): value is ReviewRuntime => !!value).map(value => [value.path, value])).values()];
}
