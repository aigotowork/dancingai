/** @aiPurpose Persist a bounded fixed-feedback manifest with independently readable attachment copies. */
import {hashBytes} from '../../model/model/hash.js';
import {isFeedbackAddress} from '../../model/model/index.js';
import type {CurrentBytesStore} from '../../model/model/index.js';
import {feedbackShareJson, feedbackShareContentJson} from '../../model/model/sharing/index.js';
import type {FeedbackShareFailure, FeedbackShareWriteStep, FixedFeedbackShare, FixedFeedbackShareStore, FixedFeedbackAsset} from '../../model/model/sharing/index.js';
import {isFixedFeedbackShare} from './validation.js';

type Manifest = {format: 'feedback-share-manifest/1'; digest: string; share: FixedFeedbackShare};
const failure = (code: FeedbackShareFailure['code'], message: string, address: string): FeedbackShareFailure => ({code, message, address});
class InvalidShare extends Error {}
async function verifyShare(share: FixedFeedbackShare) {
  if (await hashBytes(feedbackShareContentJson(share.content)) !== share.version) throw new InvalidShare('Captured content does not match its version.');
  const lengths = new Map<string, number>();
  for (const resource of share.content.resources) if (resource.content.state === 'copied') {
    const earlier = lengths.get(resource.content.asset);
    if (earlier !== undefined && earlier !== resource.content.byteLength) throw new InvalidShare('The same asset has inconsistent declared byte lengths.');
    lengths.set(resource.content.asset, resource.content.byteLength);
  }
}
async function verifyAssets(share: FixedFeedbackShare, assets: FixedFeedbackAsset[]) {
  const available = new Map<string, FixedFeedbackAsset>();
  for (const asset of assets) {
    if (available.has(asset.id) || !(asset.bytes instanceof Uint8Array) || await hashBytes(asset.bytes) !== asset.id) throw new InvalidShare('Invalid or duplicate fixed asset digest.');
    available.set(asset.id, asset);
  }
  const used = new Set<string>();
  for (const resource of share.content.resources) if (resource.content.state === 'copied') {
    const asset = available.get(resource.content.asset);
    if (!asset || asset.bytes.byteLength !== resource.content.byteLength) throw new InvalidShare('Missing fixed attachment bytes or incorrect byte length.');
    used.add(asset.id);
  }
  if (used.size !== available.size) throw new InvalidShare('Unreferenced bytes are not part of this fixed selection.');
}
async function decode(bytes: Uint8Array): Promise<Manifest> {
  const parsed: unknown = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes));
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new InvalidShare('Expected a fixed-feedback manifest.');
  const manifest = parsed as Manifest;
  if (manifest.format !== 'feedback-share-manifest/1') throw new InvalidShare('Unsupported fixed-feedback manifest format.');
  if (!isFixedFeedbackShare(manifest.share)) throw new InvalidShare('Invalid fixed-feedback manifest.');
  await verifyShare(manifest.share);
  if (await hashBytes(feedbackShareJson(manifest.share)) !== manifest.digest) throw new InvalidShare('Fixed manifest integrity mismatch.');
  return manifest;
}
function manifestAddress(address: string) {
  if (!isFeedbackAddress(address) || address.includes('#')) throw new InvalidShare('A fixed manifest needs a normalized storage byte key without a record fragment.');
}
function assetAddress(address: string, asset: string) {return `${address}.assets/${asset.slice('sha256:'.length)}.bin`;}

/** @aiPurpose Open fixed creation and finite readers over an existing byte store. @aiUsage Keys address stored bytes, not physical files. read touches only the manifest (default 12MiB); readAsset verifies one asset (default 8MiB). Creates write assets first, manifest last and report every attempted effect; no partial values are removed or reused. */
export function createFeedbackShareStore(input: {bytes: CurrentBytesStore; maxManifestBytes?: number; maxAssetBytes?: number; maxTotalAssetBytes?: number}): FixedFeedbackShareStore {
  const maxManifestBytes = input.maxManifestBytes ?? 12 * 1024 * 1024, maxAssetBytes = input.maxAssetBytes ?? 8 * 1024 * 1024, maxTotalAssetBytes = input.maxTotalAssetBytes ?? 32 * 1024 * 1024;
  if ([maxManifestBytes, maxAssetBytes, maxTotalAssetBytes].some(value => !Number.isSafeInteger(value) || value < 1)) throw new Error('Byte bounds must be positive safe integers.');
  async function load(address: string, expectedDigest?: string) {
    try {
      manifestAddress(address);
      const result = await input.bytes.readBytes(address, maxManifestBytes);
      if (!result.ok) return result;
      if (result.value.byteLength > maxManifestBytes) return {ok: false as const, error: failure('limit_exceeded', 'Fixed manifest exceeds maxManifestBytes.', address)};
      const manifest = await decode(result.value);
      if (expectedDigest !== undefined && expectedDigest !== manifest.digest) return {ok: false as const, error: failure('conflict', 'Fixed manifest differs from the selected digest.', address)};
      return {ok: true as const, value: manifest};
    } catch (error) {return {ok: false as const, error: failure('invalid_share', error instanceof Error ? error.message : String(error), address)};}
  }
  return {
    async read(address, expectedDigest) {
      const result = await load(address, expectedDigest);
      return result.ok ? {ok: true, value: {address, digest: result.value.digest, share: result.value.share}} : result;
    },
    async readAsset(reference, asset) {
      if (typeof reference?.digest !== 'string' || !/^sha256:[a-f0-9]{64}$/.test(reference.digest)) return {ok: false, error: failure('invalid_input', 'A selected manifest digest is required for asset reading.', reference?.address)};
      const result = await load(reference.address, reference.digest);
      if (!result.ok) return result;
      const selected = result.value.share.content.resources.find(value => value.content.state === 'copied' && value.content.asset === asset)?.content;
      if (selected?.state !== 'copied') return {ok: false, error: failure('not_found', 'Asset is not in this fixed share.', reference.address)};
      const address = assetAddress(reference.address, asset);
      if (selected.byteLength > maxAssetBytes) return {ok: false, error: failure('limit_exceeded', 'Selected asset exceeds maxAssetBytes.', address)};
      try {
        const bytes = await input.bytes.readBytes(address, maxAssetBytes);
        if (!bytes.ok) return bytes;
        if (bytes.value.byteLength !== selected.byteLength) return {ok: false, error: failure('invalid_share', 'Fixed attachment bytes differ from their declared length or digest.', address)};
        const original = new Uint8Array(bytes.value);
        if (await hashBytes(original) !== asset) return {ok: false, error: failure('invalid_share', 'Fixed attachment bytes differ from their declared length or digest.', address)};
        return {ok: true, value: original};
      } catch (error) {return {ok: false, error: failure('io_error', error instanceof Error ? error.message : String(error), address)};}
    },
    async create(address, value, originalAssets) {
      let encoded: Uint8Array, manifest: Manifest, assets: FixedFeedbackAsset[];
      const steps: FeedbackShareWriteStep[] = [];
      try {
        manifestAddress(address);
        const share: FixedFeedbackShare = JSON.parse(JSON.stringify(value));
        if (!isFixedFeedbackShare(share)) throw new InvalidShare('Invalid fixed-feedback manifest.');
        assets = originalAssets.map(asset => ({id: asset.id, bytes: new Uint8Array(asset.bytes)}));
        await verifyShare(share); await verifyAssets(share, assets);
        if (assets.some(asset => asset.bytes.byteLength > maxAssetBytes) || assets.reduce((size, asset) => size + asset.bytes.byteLength, 0) > maxTotalAssetBytes) {
          return {ok: false, effect: 'none', steps, error: failure('limit_exceeded', 'Fixed assets exceed configured byte bounds.', address)};
        }
        manifest = {format: 'feedback-share-manifest/1', digest: await hashBytes(feedbackShareJson(share)), share};
        encoded = new TextEncoder().encode(feedbackShareJson(manifest));
        if (encoded.byteLength > maxManifestBytes) return {ok: false, effect: 'none', steps, error: failure('limit_exceeded', 'Fixed manifest exceeds maxManifestBytes.', address)};
        // Refuse an existing manifest before creating any new bytes. The final exclusive create remains authoritative.
        const existing = await input.bytes.readBytes(address, maxManifestBytes);
        if (existing.ok) return {ok: false, effect: 'none', steps, error: failure('already_exists', 'A fixed manifest already exists at this address.', address)};
        if (existing.error.code !== 'not_found') return {ok: false, effect: 'none', steps, error: existing.error};
      } catch (error) {return {ok: false, effect: 'none', steps, error: failure('invalid_share', error instanceof Error ? error.message : String(error), address)};}
      const writes = assets.map(asset => ({kind: 'asset' as const, address: assetAddress(address, asset.id), bytes: asset.bytes, limit: maxAssetBytes}));
      const planned = [...writes, {kind: 'manifest' as const, address, bytes: encoded, limit: maxManifestBytes}];
      for (const step of planned) {
        try {
          const result = await input.bytes.createBytes(step.address, step.bytes, step.limit);
          if (!result.ok) {
            steps.push({kind: step.kind, address: step.address, effect: result.effect, error: result.error});
            return {ok: false, error: result.error, effect: result.effect === 'unknown' ? 'unknown' : steps.some(value => value.effect === 'saved') ? 'partial' : 'none', steps};
          }
          steps.push({kind: step.kind, address: step.address, effect: 'saved'});
        } catch (error) {
          const cause = failure('io_error', error instanceof Error ? error.message : String(error), step.address);
          steps.push({kind: step.kind, address: step.address, effect: 'unknown', error: cause});
          return {ok: false, effect: 'unknown', error: cause, steps};
        }
      }
      return {ok: true, value: {address, digest: manifest.digest, share: manifest.share}, steps};
    },
  };
}
