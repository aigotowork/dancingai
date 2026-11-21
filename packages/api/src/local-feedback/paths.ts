/** @aiPurpose Check configured directory paths without acquiring resource storage authority. */
import {lstat, realpath} from 'node:fs/promises';
import {join, posix} from 'node:path';
/** @aiPurpose Reject path guessing and symlink traversal for local material operations. @aiUsage relative is canonical root-relative text; this operation creates no directories. */
export async function checkedPath(root: string, relative: string): Promise<string> {
  if (!safeRelative(relative)) throw new TypeError('Use a canonical path within the configured root');
  if (await realpath(root) !== root || (await lstat(root)).isSymbolicLink()) throw new TypeError('Original root is unavailable');
  const parts = relative === '.' ? [] : relative.split('/');
  let current = root;
  for (let i = 0; i < parts.length; i++) {
    current = join(current, parts[i]!);
    const stat = await lstat(current).catch(error => {if (error.code === 'ENOENT') return undefined; throw error;});
    if (stat?.isSymbolicLink() || i < parts.length - 1 && stat && !stat.isDirectory()) throw new TypeError('Symlink or non-directory path is not admitted');
    if (!stat && i < parts.length - 1) throw new TypeError('Parent directory is unavailable');
  }
  return current;
}
/** @aiPurpose Recognize canonical admitted root-relative paths. @aiUsage This pure check is followed by actual no-symlink traversal. */
export function safeRelative(value: string): boolean {
  return value === '.' || typeof value === 'string' && value.length > 0 && value.length <= 4096 && !value.startsWith('/') && !value.includes('\\') && !/[\x00-\x1f\x7f#?]/.test(value) && value === posix.normalize(value) && value.split('/').every(part => part !== '.' && part !== '..' && part !== '.git' && part !== '.xschema-cache');
}
