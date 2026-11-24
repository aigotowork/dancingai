/** @aiPurpose Keep direct observations within finite input budgets and one stable file version. */
import {constants, type BigIntStats} from 'node:fs';
import {lstat, open, opendir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {posix} from 'node:path';
import type {CurrentFailure} from '../../model/model/index.js';
import {FileFeedbackError} from './contracts.js';
import {checkedAddress} from './paths.js';
import {checkedFile, fileErrorCode} from './files.js';
import type {FileFeedbackReaderOptions} from './reader-contracts.js';

const signature = (stat: BigIntStats) => [stat.dev, stat.ino, stat.mode, stat.size, stat.mtimeNs, stat.ctimeNs].join(':');
const missing = (error: unknown) => ['ENOENT', 'ENOTDIR'].includes(fileErrorCode(error) ?? '');
class AdmissionFailure extends Error {
  constructor(readonly failure: CurrentFailure) {super(failure.message);}
}
/** @aiPurpose Retain detailed local and borrowed policy failures in Core's ordinary result envelope. @aiUsage Resource-limit and changed-source codes remain explicit diagnostics without changing Core write semantics. */
export function readerFailure(error: unknown, address: string): CurrentFailure {
  if (error instanceof AdmissionFailure) return error.failure;
  const source = fileErrorCode(error), message = error instanceof Error ? error.message : 'Direct file observation failed.';
  const code = missing(error) || source === 'not_found' ? 'not_found' : ['outside_workspace', 'symlink', 'ELOOP'].includes(source ?? '') ? 'out_of_scope'
    : ['invalid_document', 'invalid_content', 'content_in_metadata', 'invalid_encoding'].includes(source ?? '') ? 'invalid_document'
      : error instanceof FileFeedbackError ? 'invalid_input' : 'io_error';
  return {code, message, address, diagnostics: [{code: source ?? code, message, address}]};
}
/** @aiPurpose Reject unbounded or invalid reader budgets before I/O. @aiUsage Used by the owner and explicit byte/result limits. */
export function readerLimit(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value < 1) throw new FileFeedbackError('invalid_input', `${name} must be a positive safe integer.`);
}
/** @aiPurpose Retain raw bytes and their compatible SHA-256 identity without interpreting material content. @aiUsage Private cached values are released when the operation closes. */
export type ReaderBytes = {bytes: Uint8Array; fingerprint: string; version: string};

/** @aiPurpose Own finite raw inputs for one direct operation. @aiUsage Every access borrows fresh admission; cached bytes are operation observations, not permission grants or a persistent inventory. */
export class ReaderInput {
  private bytes = new Map<string, Promise<ReaderBytes>>();
  private totalBytes = 0;
  private entries = 0;
  constructor(private root: string, private options: FileFeedbackReaderOptions) {}

  async admit(path: string): Promise<void> {
    checkedAddress(path, true);
    const result = await this.options.admit(path);
    if (!result.ok) throw new AdmissionFailure(result.error);
  }
  clear(): void {this.bytes.clear();}
  async path(address: string): Promise<string> {
    // checkedFile validates the root even for dot; its sentinel is never opened.
    return address === '.' ? (await checkedFile(this.root, '.feedback-reader-root-check'), this.root) : checkedFile(this.root, address);
  }
  async inspect(address: string): Promise<'file' | 'directory' | 'missing'> {
    await this.admit(address);
    try {
      const stat = await lstat(await this.path(address));
      if (stat.isSymbolicLink()) throw new FileFeedbackError('symlink', 'Symbolic links are not followed.', address);
      if (stat.isDirectory()) return 'directory';
      if (stat.isFile()) return 'file';
      throw new FileFeedbackError('wrong_kind', 'Expected a regular file or directory.', address);
    } catch (error) {if (missing(error)) return 'missing'; throw error;}
  }
  async read(address: string, maxBytes = this.options.maxFileBytes): Promise<ReaderBytes> {
    readerLimit(maxBytes, 'maxBytes');
    checkedAddress(address);
    await this.admit(address);
    let input = this.bytes.get(address);
    if (!input) {
      input = this.readStable(address, Math.min(maxBytes, this.options.maxFileBytes));
      this.bytes.set(address, input);
    }
    const result = await input;
    if (result.bytes.byteLength > maxBytes) throw new FileFeedbackError('resource_too_large', 'File exceeds maxBytes.', address);
    return result;
  }
  /** Re-admit and compare the actual carrier identity after the operation uses cached interpretations. */
  async verifyObserved(signal?: AbortSignal): Promise<void> {
    for (const [address, input] of this.bytes) {
      signal?.throwIfAborted();
      const original = await input.catch(() => undefined);
      if (!original) continue; // Failed observations did not support a returned record.
      await this.admit(address);
      const current = await lstat(await this.path(address), {bigint: true});
      this.regular(current, address);
      if (original.version !== signature(current)) throw new FileFeedbackError('changed_resource', 'File changed since its bounded read.', address);
    }
    signal?.throwIfAborted();
  }
  private async readStable(address: string, maxBytes: number): Promise<ReaderBytes> {
    const path = await this.path(address), prior = await lstat(path, {bigint: true});
    this.regular(prior, address);
    const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const before = await handle.stat({bigint: true});
      this.regular(before, address);
      if (signature(prior) !== signature(before)) throw new FileFeedbackError('changed_resource', 'File changed before its read.', address);
      if (before.size > BigInt(maxBytes)) throw new FileFeedbackError('resource_too_large', 'File exceeds maxFileBytes/maxBytes.', address);
      if (before.size > BigInt(this.options.maxTotalBytes - this.totalBytes)) throw new FileFeedbackError('input_budget_exceeded', 'Operation exceeds maxTotalBytes.', address);
      const size = Number(before.size);
      this.totalBytes += size;
      const bytes = new Uint8Array(size + 1);
      let length = 0;
      while (length < bytes.length) {
        const result = await handle.read(bytes, length, bytes.length - length, length);
        if (!result.bytesRead) break;
        length += result.bytesRead;
      }
      const after = await handle.stat({bigint: true});
      const current = await lstat(await this.path(address), {bigint: true}).catch(error => {
        if (missing(error)) throw new FileFeedbackError('changed_resource', 'File disappeared during its read.', address);
        throw error;
      });
      this.regular(current, address);
      if (length !== size || signature(before) !== signature(after) || signature(after) !== signature(current)) {
        throw new FileFeedbackError('changed_resource', 'File changed during its bounded read.', address);
      }
      const observed = bytes.slice(0, length);
      return {bytes: observed, fingerprint: `sha256:${createHash('sha256').update(observed).digest('hex')}`, version: signature(after)};
    } finally {await handle.close();}
  }
  private regular(stat: BigIntStats, address: string): void {
    if (stat.isSymbolicLink()) throw new FileFeedbackError('symlink', 'Symbolic links are not followed.', address);
    if (!stat.isFile()) throw new FileFeedbackError('wrong_kind', 'Expected a regular file.', address);
  }
  async directory(address: string): Promise<{paths: string[]; status: 'complete' | 'missing' | 'truncated'}> {
    const kind = await this.inspect(address);
    if (kind === 'missing') return {paths: [], status: 'missing'};
    if (kind !== 'directory') throw new FileFeedbackError('wrong_kind', 'Expected a directory.', address);
    const path = await this.path(address), before = await lstat(path, {bigint: true});
    if (before.isSymbolicLink()) throw new FileFeedbackError('symlink', 'Symbolic links are not followed.', address);
    if (!before.isDirectory()) throw new FileFeedbackError('changed_resource', 'Directory changed before enumeration.', address);
    if (this.entries >= this.options.maxDirectoryEntries) return {paths: [], status: 'truncated'};
    const directory = await opendir(path, {bufferSize: 1}), paths: string[] = [];
    let status: 'complete' | 'truncated' = 'complete';
    try {
      for (;;) {
        const entry = await directory.read();
        if (!entry) break;
        if (this.entries >= this.options.maxDirectoryEntries) {status = 'truncated'; break;}
        this.entries++;
        // Include supported leaf names even when symlink/special: observation reports the actual refusal.
        if (!entry.isDirectory() && /\.(?:md|markdown|ya?ml)$/i.test(entry.name)) paths.push(posix.join(address, entry.name));
      }
      const after = await lstat(await this.path(address), {bigint: true});
      if (signature(before) !== signature(after)) throw new FileFeedbackError('changed_resource', 'Directory changed during enumeration.', address);
      return {paths: paths.sort(), status};
    } finally {await directory.close();}
  }
}

/** @aiPurpose Decode original UTF-8 without rewriting BOM or line endings. @aiUsage Binary data remains available through readBytes. */
export function readerText(bytes: Uint8Array, address: string): string {
  try {return new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(bytes);}
  catch {throw new FileFeedbackError('invalid_encoding', 'Expected valid UTF-8 text.', address);}
}
