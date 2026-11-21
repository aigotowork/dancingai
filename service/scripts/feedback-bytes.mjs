import {createHash, randomUUID} from 'node:crypto';
import {constants} from 'node:fs';
import {link, mkdir, open, realpath, unlink} from 'node:fs/promises';
import {isAbsolute, join} from 'node:path';

function failure(address, code, message, detail) {
  return {ok: false, error: {code, address, message, ...(detail ? {diagnostics: [{code: detail, message, address}]} : {})}};
}

async function syncDirectory(path) {
  const handle = await open(path, constants.O_RDONLY | constants.O_DIRECTORY);
  try {await handle.sync();} finally {await handle.close();}
}

/**
 * A CurrentBytesStore for the central service's private, local data volume.
 * Keys are opaque SQLite Feedback addresses. Only the SQLite binding handles legacy BLOBs.
 * Each published file is immutable and appears only after the full payload has been written.
 */
export function createFilesystemFeedbackBytes(data, projectId, namespace = 'feedback') {
  if (!isAbsolute(data) || typeof projectId !== 'string' || !/^[A-Za-z0-9_-]{1,256}$/.test(projectId)) {
    throw new TypeError('Feedback byte storage requires an absolute data path and a valid project id.');
  }
  if (!['feedback', 'projects'].includes(namespace)) throw new TypeError('Invalid Feedback namespace');
  const feedback = join(data, namespace);
  const project = join(feedback, projectId);
  const directory = join(project, 'bytes');
  let ready;
  function prepare() {
    return ready ??= (async () => {
      await mkdir(directory, {recursive: true, mode: 0o700});
      if (await realpath(directory) !== join(await realpath(data), namespace, projectId, 'bytes')) throw new Error('Feedback bytes directory must be project-owned');
      for (const parent of [project, feedback, data]) await syncDirectory(parent);
    })().catch(error => {ready = undefined; throw error;});
  }
  function filename(address) {
    if (typeof address !== 'string' || !address.length || !address.isWellFormed() || Buffer.byteLength(address) > 16384) return;
    return join(directory, createHash('sha256').update(address).digest('hex'));
  }
  const validLimit = value => Number.isSafeInteger(value) && value > 0;
  const invalid = address => failure(address, 'invalid_input', 'Expected an opaque Feedback key and positive byte limit.');
  const tooLarge = address => failure(address, 'invalid_input', 'Attachment exceeds maxBytes.', 'resource_too_large');
  return {
    async readBytes(address, maxBytes) {
      const path = filename(address);
      if (!path || !validLimit(maxBytes)) return invalid(address);
      let file;
      try {
        await prepare();
        file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
        const stat = await file.stat();
        if (!stat.isFile()) return failure(address, 'io_error', 'Stored attachment is not a regular file.');
        if (stat.size > maxBytes) return tooLarge(address);
        const value = new Uint8Array(stat.size);
        for (let offset = 0; offset < value.length;) {
          const {bytesRead} = await file.read(value, offset, value.length - offset, offset);
          if (bytesRead === 0) return failure(address, 'io_error', 'Stored attachment was truncated.');
          offset += bytesRead;
        }
        if ((await file.stat()).size !== value.length) {
          return failure(address, 'io_error', 'Stored attachment length changed during the read.');
        }
        return {ok: true, value};
      } catch (error) {
        return !file && error.code === 'ENOENT' ? failure(address, 'not_found', 'No stored attachment exists at this key.')
          : failure(address, 'io_error', 'Could not read stored attachment.');
      } finally {
        await file?.close().catch(() => {});
      }
    },
    async createBytes(address, bytes, maxBytes) {
      const path = filename(address);
      if (!path || !validLimit(maxBytes) || !(bytes instanceof Uint8Array)) return {...invalid(address), effect: 'none'};
      if (bytes.byteLength > maxBytes) return {...tooLarge(address), effect: 'none'};
      let pending, publishing = false;
      try {
        const value = new Uint8Array(bytes);
        await prepare();
        const temporary = join(directory, `.${randomUUID()}.pending`);
        const file = await open(temporary, 'wx', 0o600);
        pending = temporary;
        try {await file.writeFile(value); await file.sync();} finally {await file.close();}
        // link publishes atomically and never replaces a prior file, even across processes.
        publishing = true;
        try {await link(pending, path);} catch (error) {
          if (error.code === 'EEXIST') return {...failure(address, 'already_exists', 'An attachment already exists at this key.'), effect: 'none'};
          throw error;
        }
        await syncDirectory(directory);
        return {ok: true, value: {address}};
      } catch {
        return {...failure(address, 'io_error', 'Could not store attachment.'), effect: publishing ? 'unknown' : 'none'};
      } finally {
        if (pending) await unlink(pending).catch(() => {});
      }
    },
  };
}
