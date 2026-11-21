/** @aiPurpose Store and read finite attachment bytes using the same safe root and carrier write lane. */
import {constants} from 'node:fs';
import {open} from 'node:fs/promises';
import {join} from 'node:path';
import type {CurrentBytesStore, CurrentFailure} from '../../model/model/index.js';
import {FileFeedbackError} from './contracts.js';
import {checkedAddress} from './paths.js';
import {checkedFile, fileErrorCode, regularFile} from './files.js';
import {serializeFileWrite} from './write-lane.js';

const limit = (maxBytes: number) => {if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) throw new FileFeedbackError('invalid_input', 'maxBytes must be a positive safe integer.');};
function failure(error: unknown, address: string): CurrentFailure {
  const source = fileErrorCode(error), message = error instanceof Error ? error.message : String(error);
  const code = source === 'ENOENT' || source === 'ENOTDIR' ? 'not_found' : source === 'EEXIST' ? 'already_exists'
    : ['outside_workspace', 'symlink'].includes(source ?? '') ? 'out_of_scope' : error instanceof FileFeedbackError ? 'invalid_input' : 'io_error';
  return {code, message, address, diagnostics: [{code: source ?? code, message, address}]};
}

/** @aiPurpose Bind bounded ordinary byte operations to an already resolved root. @aiUsage Private to the public FileFeedbackStore; each operation closes its own handle and does not retry unknown writes. */
export function fileBytes(root: string): CurrentBytesStore {
  return {
    async readBytes(address, maxBytes) {
      try {
        limit(maxBytes);
        const path = await checkedFile(root, checkedAddress(address));
        await regularFile(path);
        const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
        try {
          const before = await handle.stat();
          if (!before.isFile()) throw new FileFeedbackError('wrong_kind', 'Expected a regular attachment file.', address);
          if (before.size > maxBytes) throw new FileFeedbackError('resource_too_large', 'Attachment exceeds maxBytes.', address);
          const bytes = new Uint8Array(before.size + 1);
          let length = 0;
          while (length < bytes.byteLength) {
            const read = await handle.read(bytes, length, bytes.byteLength - length, length);
            if (!read.bytesRead) break;
            length += read.bytesRead;
          }
          const after = await handle.stat();
          if (length !== before.size || after.size !== before.size || after.mtimeMs !== before.mtimeMs || after.ctimeMs !== before.ctimeMs) throw new FileFeedbackError('changed_resource', 'Attachment changed during its bounded read.', address);
          return {ok: true, value: bytes.slice(0, length)};
        } finally {await handle.close();}
      } catch (error) {return {ok: false, error: failure(error, address)};}
    },
    createBytes(address, bytes, maxBytes) {
      let snapshot: Uint8Array;
      try {
        limit(maxBytes); checkedAddress(address);
        if (!(bytes instanceof Uint8Array)) throw new FileFeedbackError('invalid_input', 'Expected Uint8Array attachment bytes.', address);
        if (bytes.byteLength > maxBytes) throw new FileFeedbackError('resource_too_large', 'Attachment exceeds maxBytes.', address);
        snapshot = new Uint8Array(bytes);
      } catch (error) {return Promise.resolve({ok: false, effect: 'none', error: failure(error, address)});}
      return serializeFileWrite(join(root, address), async () => {
        let changed = false;
        try {
          const path = await checkedFile(root, address, true);
          await regularFile(path, true);
          const handle = await open(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o666);
          changed = true;
          try {await handle.writeFile(snapshot);} finally {await handle.close();}
          return {ok: true, value: {address}};
        } catch (error) {return {ok: false, effect: changed ? 'unknown' : 'none', error: failure(error, address)};}
      });
    },
  };
}
