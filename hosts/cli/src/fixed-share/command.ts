/** @aiPurpose Read and export fixed content through the public offline reader, without source workspace discovery. */
import {publishLocalOutput} from '../current-files/local-output.js';
import {basename, dirname, resolve} from 'node:path';
import {openFileFeedbackStore, resolveFileFeedbackWorkspace} from '@dancingai/feedback/storage/files';
import {createFileFeedbackShareStore} from '@dancingai/feedback/storage/files/sharing';
import type {FixedFeedbackShareReader, FixedFeedbackShareRead} from '@dancingai/feedback/model/sharing';
import type {FileInvocation} from '../current-files/arguments.js';
import {renderFixedShare} from './html.js';

type AssetRead = {id: string; ok: true; bytes: Uint8Array} | {id: string; ok: false; error: {code: string; message: string}};
/** @aiPurpose Run offline inspection or create-only publication. @aiUsage Only the selected fixed file and its reader-owned assets are read; no live source or config is consulted. */
export async function runFixedShare(invocation: FileInvocation, signal: AbortSignal): Promise<{result: unknown; code: number}> {
  const path = resolve(invocation.operands[0]!);
  const workspace = await resolveFileFeedbackWorkspace({cwd: dirname(path), workspaceRoot: dirname(path), configFile: false});
  const reader = createFileFeedbackShareStore({bytes: openFileFeedbackStore(workspace)});
  const selected = await reader.read(basename(path), invocation.values.digest as string | undefined);
  if (!selected.ok) return {result: selected, code: 1};
  signal.throwIfAborted();
  if (invocation.command === 'share asset') {
    const id = invocation.values.asset as string;
    const result = await readAsset(reader, selected.value, id, invocation.maxBytes ?? 8 * 1024 * 1024);
    if (!result.ok) return {result, code: 1};
    signal.throwIfAborted();
    return publishLocalOutput(resolve(invocation.values.output as string), result.bytes, {address: path, digest: selected.value.digest, asset: id, byteLength: result.bytes.byteLength}, 0);
  }
  const assets: AssetRead[] = [];
  let total = 0;
  for (const resource of selected.value.share.content.resources) {
    if (resource.content.state !== 'copied') continue;
    const id = resource.content.asset;
    if (assets.some(asset => asset.id === id)) continue;
    signal.throwIfAborted();
    const asset = await readAsset(reader, selected.value, resource.content.asset, Math.min(invocation.maxBytes ?? 8 * 1024 * 1024, 32 * 1024 * 1024 - total));
    if (asset.ok) total += asset.bytes.byteLength;
    assets.push(asset);
  }
  const complete = selected.value.share.content.coverage.complete && assets.every(asset => asset.ok);
  const result = {ok: true, value: selected.value, complete, assets: assets.map(asset => asset.ok ? {id: asset.id, ok: true, byteLength: asset.bytes.byteLength} : asset)};
  if (invocation.command === 'share inspect') return {result, code: complete ? 0 : 2};
  const html = renderFixedShare(selected.value, assets);
  signal.throwIfAborted();
  return publishLocalOutput(resolve(invocation.values.output as string), html, result, complete ? 0 : 2);
}
async function readAsset(reader: FixedFeedbackShareReader, selected: FixedFeedbackShareRead, id: string, maxBytes: number): Promise<AssetRead> {
  const declared = selected.share.content.resources.find(resource => resource.content.state === 'copied' && resource.content.asset === id)?.content;
  if (!declared || declared.state !== 'copied') return {id, ok: false, error: {code: 'not_found', message: 'Asset is not declared by the selected fixed content'}};
  if (declared.byteLength > maxBytes) return {id, ok: false, error: {code: 'limit_exceeded', message: 'Attachment exceeds the selected byte or total export budget'}};
  const result = await reader.readAsset(selected, id);
  return result.ok ? {id, ok: true, bytes: result.value} : {id, ok: false, error: result.error};
}