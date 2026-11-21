/** @aiPurpose Isolates the explicitly approved deprecated filesystem-path bridge for real local extension storage. */
import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import type * as Vscode from 'vscode';
/** @aiPurpose Carries only the real public extension storage location. @aiUsage Production passes ExtensionContext; tests supply only their explicitly owned filesystem roots. */
export type ExtensionStorageLocation = Readonly<Pick<Vscode.ExtensionContext, 'globalStorageUri' | 'globalStoragePath'>>;
/** @aiPurpose Records successful Node/provider byte agreement and probe cleanup. @aiUsage This proves location identity, not provider durability or a business write. */
export type StorageLocationWitness = { readonly scheme: string; readonly identicalBytes: true; readonly probeRemoved: true };
/** @aiPurpose Resolves only the supported local storage schemes through the public absolute-path contract. @aiUsage Call behind trusted desktop guards; never substitute arbitrary URI.fsPath. */
export function declaredStoragePath(location: ExtensionStorageLocation): string {
  if (!['file', 'vscode-userdata'].includes(location.globalStorageUri.scheme) || location.globalStorageUri.authority) throw new Error('扩展存储仅支持本机 file 或 vscode-userdata，且 authority 必须为空。');
  // Public but deprecated: https://code.visualstudio.com/api/references/vscode-api#ExtensionContext.globalStoragePath
  const root = location.globalStoragePath;
  if (!root || !path.isAbsolute(root) || root.includes('\0')) throw new Error('扩展公开的 globalStoragePath 必须是非空绝对文件系统路径。');
  return root;
}
/** @aiPurpose Verifies the installed host maps its storage URI to the declared local directory. @aiUsage The guard runs before every write; only this uniquely owned probe is removed, including on failure. */
export async function verifyExtensionStorage(api: typeof Vscode, location: ExtensionStorageLocation, guard: () => void): Promise<StorageLocationWitness> {
  guard(); const root = declaredStoragePath(location);
  await fs.mkdir(root, { recursive: true, mode: 0o700 });
  const stat = await fs.lstat(root); if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('扩展存储必须是实际本机目录。');
  const name = `.icomment-location-probe-${randomUUID()}`, file = path.join(root, name);
  const expected = Buffer.from(`iComment local storage probe\r\n${randomUUID()}\n`);
  let owned = false;
  try {
    guard(); const handle = await fs.open(file, 'wx', 0o600); owned = true;
    try { guard(); await handle.writeFile(expected); await handle.sync(); } finally { await handle.close(); }
    const actualNode = await fs.readFile(file), actualHost = await api.workspace.fs.readFile(api.Uri.joinPath(location.globalStorageUri, name));
    if (!expected.equals(actualNode) || !expected.equals(actualHost)) throw new Error('扩展存储路径与 URI 字节不一致，停止本机保存。');
    guard();
  } finally {
    if (owned) { await fs.unlink(file); const dir = await fs.open(root, 'r'); try { await dir.sync(); } finally { await dir.close(); } }
  }
  return { scheme: location.globalStorageUri.scheme, identicalBytes: true, probeRemoved: true };
}
