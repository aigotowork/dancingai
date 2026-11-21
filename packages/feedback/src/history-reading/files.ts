/** @aiPurpose Read bounded regular files beneath a pinned historical root without creating or modifying files. */
import {constants} from 'node:fs';
import {lstat, open, realpath} from 'node:fs/promises';
import {isAbsolute, join} from 'node:path';
import {fail} from './format.js';
export async function historyFiles(directory: string) {
  if (!isAbsolute(directory)) fail('invalid', 'History directory must be absolute.');
  const first = await lstat(directory);
  if (!first.isDirectory() || first.isSymbolicLink()) fail('invalid', 'History root must be a real directory.');
  const root = await realpath(directory);
  async function path(parts: readonly string[]) {
    if (parts.some(part => !part || part === '.' || part === '..' || /[\\/\0]/u.test(part))) fail('integrity', 'Invalid historical path component.');
    const current = await lstat(root);
    if (!current.isDirectory() || current.dev !== first.dev || current.ino !== first.ino) fail('integrity', 'History root was replaced.');
    for (let index = 1; index < parts.length; index++) {
      const dir = await lstat(join(root, ...parts.slice(0, index)));
      if (!dir.isDirectory() || dir.isSymbolicLink()) fail('integrity', 'Historical parent must be a real directory.');
    }
    return join(root, ...parts);
  }
  async function read(parts: readonly string[], max: number): Promise<Uint8Array> {
    const location = await path(parts);
    const file = await open(location, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const before = await file.stat();
      if (!before.isFile()) fail('integrity', 'Historical file must be regular.');
      if (before.size > max) fail('limit', 'Historical file exceeds the selected byte budget.');
      const bytes = new Uint8Array(before.size);
      for (let offset = 0; offset < bytes.length;) {
        const result = await file.read(bytes, offset, bytes.length - offset, offset);
        if (!result.bytesRead) fail('integrity', 'Historical file ended before its recorded length.');
        offset += result.bytesRead;
      }
      const after = await file.stat();
      if (after.size !== before.size || after.mtimeMs !== before.mtimeMs) fail('integrity', 'Historical file changed during reading.');
      return bytes;
    } finally { await file.close(); }
  }
  return {root, path, read};
}
export type HistoryFiles = Awaited<ReturnType<typeof historyFiles>>;
export function absent(error: unknown): boolean { return error instanceof Error && 'code' in error && error.code === 'ENOENT'; }
