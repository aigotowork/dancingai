/** @aiPurpose Fence concurrent native writers of the same original physical root. */
import {open, readFile, unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
/** @aiPurpose Hold an exclusive session marker until admitted operations and the provider close. @aiUsage A stale marker after abrupt death requires explicit operator inspection; never auto-break or replay. Other current hosts must retain their single-writer discipline. */
export async function ownNativeFileRoot(root: string): Promise<() => Promise<void>> {
  const path = join(root, '.harness-native-files.lock');
  const token = JSON.stringify({kind: 'native-file-session', pid: process.pid, token: randomUUID(), root});
  const handle = await open(path, 'wx', 0o600);
  try {await handle.writeFile(token); await handle.sync();} catch (error) {await handle.close(); throw error;}
  let closing: Promise<void> | undefined;
  return () => closing ??= (async () => {
    try {if (await readFile(path, 'utf8') !== token) throw new Error('Original native root marker changed; refusing to remove it'); await unlink(path);}
    finally {await handle.close();}
  })();
}
