/** @aiPurpose Implement direct current-file CRUD with one operation per file and no historical or transaction machinery. */
import {constants} from "node:fs";
import {open, rename, unlink} from "node:fs/promises";
import {randomBytes} from "node:crypto";
import {dirname, isAbsolute, join} from "node:path";
import type {CurrentFailure, CurrentWriteResult, CurrentDocument} from "../../model/model/index.js";
import {checkCurrentRecord, currentRecordLocation, currentDocumentFingerprint, currentBasisConflict} from '../../model/model/index.js';
import {FileFeedbackError} from "./contracts.js";
import type {FileFeedbackStore, FileFeedbackWorkspace} from "./contracts.js";
import {createCurrentFile, parseCurrentFile, updateCurrentFile} from "./codec.js";
import {checkedFile, fileErrorCode, readCurrentText, regularFile} from "./files.js";
import {checkedRecordAddress} from "./paths.js";
import {embeddedDocument, editEmbedded} from './embedded.js';
import {nextComment} from './collection.js';
import {serializeFileWrite} from './write-lane.js';
import {fileBytes} from './bytes.js';

function failure(error: unknown, address: string): CurrentFailure {
  const code = fileErrorCode(error);
  const message = error instanceof Error ? error.message : "File operation failed.";
  if (code === "ENOENT" || code === "ENOTDIR") return {code: "not_found", message, address};
  if (code === "EEXIST") return {code: "already_exists", message, address};
  if (error instanceof FileFeedbackError) {
    const category = error.code === 'not_found' || error.code === 'already_exists' ? error.code : ["outside_workspace", "symlink"].includes(error.code) ? "out_of_scope"
      : ["invalid_document", "invalid_content", "content_in_metadata", "unsupported_yaml_edit", "invalid_encoding"].includes(error.code) ? "invalid_document" : "invalid_input";
    return {code: category, message, address, diagnostics: [{code: error.code, message, address}]};
  }
  return {code: "io_error", message, address};
}

/** @aiPurpose Bind canonical document ports to one resolved workspace. @aiUsage Same-process carrier writes serialize across stores; external processes still require single-writer discipline. Each call closes all handles. */
export function openFileFeedbackStore(workspace: FileFeedbackWorkspace): FileFeedbackStore {
  const root = workspace.root;
  if (!isAbsolute(root)) throw new FileFeedbackError("invalid_path", "Expected a resolved absolute workspace root.", root);
  const file = (address: string, parents = false) => checkedFile(root, checkedRecordAddress(currentRecordLocation(address).file), parents);
  const store: FileFeedbackStore = {
    ...fileBytes(root),
    async createAnnotation(collection, draft) {
      let address = collection;
      try {
        checkedRecordAddress(collection);
        if (!/\.ya?ml$/i.test(collection)) throw new FileFeedbackError('invalid_input', 'Collection allocation requires a YAML carrier.', collection);
        const path = await file(collection, true);
        const exists = await regularFile(path, true);
        const allocate = (parsed: ReturnType<typeof parseCurrentFile>): string => {
          const next = nextComment(parsed.document.metadata, collection);
          if (next >= Number.MAX_SAFE_INTEGER) throw new FileFeedbackError('invalid_document', 'Collection counter is exhausted.', collection);
          address = `${collection}#comments/c${next}`;
          const document = {...draft, address};
          const checked = checkCurrentRecord(document);
          if (draft.metadata.schema !== 'feedback-annotation' || !checked.valid) throw new FileFeedbackError('invalid_input', 'Expected a valid annotation draft.', address);
          return editEmbedded(parsed, address, {create: document});
        };
        const result = exists ? await replace(collection, allocate) : await store.create(parseCurrentFile(collection, allocate(parseCurrentFile(collection, 'schema: feedback-collection\ncomments: {}\n'))).document);
        return result.ok ? {ok: true, value: {address}} : {...result, error: {...result.error, address}};
      } catch (error) {return {ok: false, effect: 'none', error: failure(error, address)};}
    },
    async read(address) {
      try {
        const text = await readCurrentText(await file(address));
        const location = currentRecordLocation(address), parsed = parseCurrentFile(location.file, text);
        return {ok: true, value: location.field.length ? embeddedDocument(parsed, address) : parsed.document};
      } catch (error) {return {ok: false, error: failure(error, address)};}
    },
    async create(document: CurrentDocument): Promise<CurrentWriteResult<{address: string}>> {
      const address = document?.address;
      let changed = false;
      try {
        const location = currentRecordLocation(address);
        checkedRecordAddress(location.file);
        if (location.field.length) {
          const path = await file(address, true);
          const exists = await regularFile(path, true);
          if (exists) return replace(address, parsed => editEmbedded(parsed, address, {create: document}));
          if (location.field.length !== 2 || location.field[0] !== 'comments') throw new FileFeedbackError('not_found', 'Reply owner does not exist.', address);
          const parsed = parseCurrentFile(location.file, 'schema: feedback-collection\ncomments: {}\n');
          const source = editEmbedded(parsed, address, {create: document});
          const result = await store.create(parseCurrentFile(location.file, source).document);
          return result.ok ? {ok: true, value: {address}} : {...result, error: {...result.error, address}};
        }
        const text = createCurrentFile(document);
        const path = await file(address, true);
        await regularFile(path, true);
        const handle = await open(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o666);
        changed = true;
        try {await handle.writeFile(text, "utf8");} finally {await handle.close();}
        return {ok: true, value: {address}};
      } catch (error) {return {ok: false, error: failure(error, address), effect: changed ? "unknown" : "none"};}
    },
    async update(address, patch) {
      return replace(address, parsed => currentRecordLocation(address).field.length ? editEmbedded(parsed, address, {patch}) : updateCurrentFile(parsed, patch));
    },
    async updateIf(address, patch, expected) {
      return replace(address, parsed => currentRecordLocation(address).field.length ? editEmbedded(parsed, address, {patch}) : updateCurrentFile(parsed, patch), expected);
    },
    async remove(address): Promise<CurrentWriteResult<{address: string}>> {
      try {
        if (currentRecordLocation(address).field.length) return replace(address, parsed => editEmbedded(parsed, address, {remove: true}));
        const path = await file(address);
        await regularFile(path);
        await unlink(path);
        return {ok: true, value: {address}};
      } catch (error) {return {ok: false, error: failure(error, address), effect: "none"};}
    },
  };
  const serial = <T>(address: string, action: () => Promise<T>) => serializeFileWrite(join(root, String(address).split('#')[0]!), action);
  return {
    readBytes: store.readBytes, createBytes: store.createBytes,
    read: store.read,
    createAnnotation: (collection, draft) => serial(collection, () => store.createAnnotation(collection, draft)),
    create: document => serial(document?.address, () => store.create(document)),
    update: (address, patch) => serial(address, () => store.update(address, patch)),
    updateIf: (address, patch, expected) => serial(address, () => store.updateIf!(address, patch, expected)),
    remove: address => serial(address, () => store.remove(address)),
  };
  async function replace(address: string, transform: (parsed: ReturnType<typeof parseCurrentFile>) => string, expected?: string): Promise<CurrentWriteResult<{address: string}>> {
      let temporary: string | undefined;
      let changed = false;
      try {
        const path = await file(address);
        const original = await readCurrentText(path);
        const location = currentRecordLocation(address), parsed = parseCurrentFile(location.file, original);
        if (expected !== undefined && await currentDocumentFingerprint(location.field.length ? embeddedDocument(parsed, address) : parsed.document) !== expected)
          return {ok: false, effect: 'none', error: currentBasisConflict(address)};
        const text = transform(parsed);
        if (text === original) return {ok: true, value: {address}};
        const stat = await regularFile(path);
        const temporaryPath = join(dirname(path), `.icomment-write-${randomBytes(12).toString("hex")}.tmp`);
        const handle = await open(temporaryPath, "wx", stat!.mode & 0o777);
        temporary = temporaryPath;
        try {await handle.writeFile(text, "utf8"); await handle.chmod(stat!.mode & 0o777);} finally {await handle.close();}
        await file(address);
        await regularFile(path);
        // Guard against overwriting an external edit observed while preparing the replacement.
        // External editors can still race the final rename; they do not share our write lane.
        if (expected !== undefined && await readCurrentText(path) !== original)
          return {ok: false, effect: 'none', error: currentBasisConflict(address)};
        await rename(temporary, path);
        changed = true;
        temporary = undefined;
        return {ok: true, value: {address}};
      } catch (error) {return {ok: false, error: failure(error, address), effect: changed ? "unknown" : "none"};}
      finally {
        if (temporary) await unlink(temporary).catch(() => { /* Cleanup failure does not claim rollback or replace the original I/O error. */ });
      }
  }
}
