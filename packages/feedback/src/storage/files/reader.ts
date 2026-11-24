/** @aiPurpose Compose bounded direct records, materials and finite placement reads without query/index resources. */
import {isAbsolute, posix} from 'node:path';
import {currentRecordLocation} from '../../model/model/index.js';
import type {CurrentDiagnostic, CurrentDocument, CurrentResult} from '../../model/model/index.js';
import {FileFeedbackError} from './contracts.js';
import type {FileFeedbackWorkspace} from './contracts.js';
import type {FileFeedbackReader, FileFeedbackReaderOptions, FileFeedbackObservation, FileFeedbackRecordObservation, FileFeedbackDirectoryOptions, FileFeedbackDirectoryResult} from './reader-contracts.js';
import {checkedAddress, checkedRecordAddress, fileFeedbackDirectory, isFileFeedbackCandidate} from './paths.js';
import {parseCurrentFile} from './codec.js';
import {embeddedDocument} from './embedded.js';
import {ReaderInput, readerFailure, readerLimit, readerText} from './reader-io.js';
import {readerRecords} from './reader-records.js';

type Carrier = {
  file: string;
  recordSlots: number;
  parsed: ReturnType<typeof parseCurrentFile>;
  fingerprint: string;
  records: CurrentDocument[];
  diagnostics: CurrentDiagnostic[];
  diagnosticsAt: Map<string, CurrentDiagnostic[]>;
  diagnosticsWithin: Map<string, CurrentDiagnostic[]>;
};
// Reuse only a private interpretation, never input bytes, admission or a reader.
// Each workspace has at most one weak entry; close releases all strong reader references as before.
const decoded = new WeakMap<FileFeedbackWorkspace, WeakRef<Carrier>>();
const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
function indexDiagnostics(diagnostics: CurrentDiagnostic[]): Pick<Carrier, 'diagnosticsAt' | 'diagnosticsWithin'> {
  const diagnosticsAt = new Map<string, CurrentDiagnostic[]>(), diagnosticsWithin = new Map<string, CurrentDiagnostic[]>();
  const add = (map: Map<string, CurrentDiagnostic[]>, address: string, diagnostic: CurrentDiagnostic) => {
    const items = map.get(address);
    if (items) items.push(diagnostic); else map.set(address, [diagnostic]);
  };
  for (const diagnostic of diagnostics) {
    add(diagnosticsAt, diagnostic.address, diagnostic);
    const [file, fragment] = diagnostic.address.split('#');
    if (fragment) {
      const field = fragment.split('/');
      for (let length = 2; length <= field.length; length += 2) add(diagnosticsWithin, `${file}#${field.slice(0, length).join('/')}`, diagnostic);
    }
  }
  return {diagnosticsAt, diagnosticsWithin};
}

/** @aiPurpose Open one direct reading operation with borrowed exact-path admission. @aiUsage Supply finite budgets, await calls and close in finally; no xschema dependency, recursive discovery, writes or persistent cache is created. */
export function openFileFeedbackReader(workspace: FileFeedbackWorkspace, options: FileFeedbackReaderOptions): FileFeedbackReader {
  if (!isAbsolute(workspace.root)) throw new FileFeedbackError('invalid_path', 'Expected a resolved absolute workspace root.', workspace.root);
  for (const key of ['maxFileBytes', 'maxTotalBytes', 'maxDirectoryEntries', 'maxRecords'] as const) readerLimit(options[key], key);
  if (typeof options.admit !== 'function') throw new FileFeedbackError('invalid_input', 'An exact-path admit callback is required.');
  const selectedOptions = {...options};
  const input = new ReaderInput(workspace.root, selectedOptions), carriers = new Map<string, Promise<Carrier>>();
  const pending = new Set<Promise<unknown>>();
  let closed = false, closing: Promise<void> | undefined, recordCount = 0;

  function run<T>(address: string, action: () => Promise<T>): Promise<CurrentResult<T>> {
    if (closed) return Promise.resolve({ok: false, error: readerFailure(new FileFeedbackError('reader_closed', 'Direct reader is closed.'), address)});
    const operation = Promise.resolve().then(action).then(value => ({ok: true as const, value}), error => ({ok: false as const, error: readerFailure(error, address)}));
    pending.add(operation);
    void operation.then(() => pending.delete(operation));
    return operation;
  }
  async function carrier(file: string): Promise<Carrier> {
    checkedRecordAddress(file);
    // Every byte-cache visit borrows current policy admission before reusing a carrier parse.
    const observed = await input.read(file);
    let result = carriers.get(file);
    if (!result) {
      result = (async () => {
        const source = readerText(observed.bytes, file), prior = decoded.get(workspace)?.deref();
        const reserve = () => {
          if (++recordCount > selectedOptions.maxRecords) throw new FileFeedbackError('record_budget_exceeded', 'Operation exceeds maxRecords.', file);
        };
        if (prior?.file === file && prior.fingerprint === observed.fingerprint && prior.parsed.source === source) {
          // A successful prior decode cannot grant this operation a larger logical-record allowance.
          for (let slot = 0; slot < prior.recordSlots; slot++) reserve();
          return prior;
        }
        const parsed = parseCurrentFile(file, source);
        let recordSlots = 0;
        const logical = readerRecords(parsed, () => {reserve(); recordSlots++;});
        const value = {file, recordSlots, parsed, fingerprint: observed.fingerprint, ...logical, ...indexDiagnostics(logical.diagnostics)};
        decoded.set(workspace, new WeakRef(value));
        return value;
      })();
      carriers.set(file, result);
    }
    return result;
  }
  async function select(address: string): Promise<{value: Carrier; selected: FileFeedbackRecordObservation}> {
    let location: ReturnType<typeof currentRecordLocation>;
    try {location = currentRecordLocation(address);}
    catch {throw new FileFeedbackError('invalid_path', 'Expected a canonical Feedback address.', address);}
    const value = await carrier(location.file);
    const document = location.field.length ? embeddedDocument(value.parsed, address) : value.parsed.document;
    const diagnostics = location.field.length ? [...(value.diagnosticsAt.get(location.file) ?? []),
      ...(location.field.length > 2 ? value.diagnosticsAt.get(`${location.file}#${location.field.slice(0, 2).join('/')}`) ?? [] : []),
      ...(value.diagnosticsWithin.get(address) ?? [])] : value.diagnostics;
    return {value, selected: {document, carrier: location.file, fingerprint: value.fingerprint, diagnostics}};
  }
  async function observeRecord(address: string): Promise<FileFeedbackRecordObservation> {
    return structuredClone((await select(address)).selected);
  }
  async function observe(address: string): Promise<FileFeedbackObservation> {
    const {value, selected} = await select(address);
    return structuredClone({address, ...selected, carrierDocument: value.parsed.document, source: value.parsed.source,
      records: value.records, diagnostics: value.diagnostics});
  }
  async function listDirectory(directory: string, selection: FileFeedbackDirectoryOptions = {}): Promise<FileFeedbackDirectoryResult> {
    checkedAddress(directory, true);
    if (selection.limit !== undefined) readerLimit(selection.limit, 'limit');
    const locations = new Set([directory]);
    for (const location of workspace.locations) {
      const path = posix.join(directory, location.directory);
      locations.add(path);
      locations.add(posix.join(path, 'resources'));
    }
    const result: FileFeedbackDirectoryResult = {directory, locations: [], records: [], diagnostics: [], complete: true, truncated: false};
    const candidates = new Set<string>();
    for (const path of locations) {
      const diagnostics: CurrentDiagnostic[] = [];
      try {
        const found = await input.directory(path);
        if (found.status === 'truncated') {
          result.complete = false; result.truncated = true;
          diagnostics.push({code: 'directory_budget_exceeded', message: 'Operation exceeds maxDirectoryEntries; enumeration is incomplete.', address: path});
        }
        result.locations.push({path, status: found.status, diagnostics});
        for (const file of found.paths) if (fileFeedbackDirectory(workspace, file) === directory) candidates.add(file);
      } catch (error) {
        const failure = readerFailure(error, path);
        diagnostics.push(...(failure.diagnostics ?? [{code: failure.code, message: failure.message, address: path}]));
        result.locations.push({path, status: 'unavailable', diagnostics}); result.complete = false;
      }
      result.diagnostics.push(...diagnostics);
    }
    for (const file of [...candidates].sort(compare)) {
      try {
        const value = await carrier(file);
        const schema = value.parsed.document.metadata.schema;
        result.diagnostics.push(...value.diagnostics);
        if (!value.records.length && schema !== 'feedback-collection' && isFileFeedbackCandidate(workspace, file)) {
          result.diagnostics.push({code: schema === undefined ? 'missing_feedback_schema' : 'unsupported_feedback_schema',
            message: 'Feedback candidate does not declare a readable current Feedback schema.', address: file});
        }
        for (const document of value.records) if ((!selection.schemas || selection.schemas.some(schema => schema === document.metadata.schema)) && (!selection.matches || selection.matches(document))) {
          result.records.push({document, carrier: file, fingerprint: value.fingerprint});
        }
      } catch (error) {
        const failure = readerFailure(error, file);
        // Ordinary source files without front matter are not malformed Feedback candidates.
        if (failure.code === 'invalid_document' && !isFileFeedbackCandidate(workspace, file)) continue;
        result.diagnostics.push(...(failure.diagnostics ?? [{code: failure.code, message: failure.message, address: file}]));
        result.complete = false;
        if (failure.diagnostics?.some(item => ['resource_too_large', 'input_budget_exceeded', 'record_budget_exceeded'].includes(item.code))) result.truncated = true;
      }
    }
    result.records.sort((a, b) => compare(a.document.address, b.document.address));
    if (selection.limit !== undefined && result.records.length > selection.limit) {
      result.records.length = selection.limit; result.truncated = true; result.complete = false;
      result.diagnostics.push({code: 'result_limit', message: 'Directory records exceed limit after schema and ownership filtering.', address: directory});
    }
    return structuredClone(result);
  }
  return {
    observeRecord: address => run(address, () => observeRecord(address)),
    verifyObserved: signal => run('.', () => input.verifyObserved(signal)),
    observe: address => run(address, () => observe(address)),
    read: address => run(address, async () => (await observeRecord(address)).document),
    listDirectory: (directory, selection) => run(directory, () => listDirectory(directory, selection)),
    inspect: path => run(path, async () => ({path, kind: await input.inspect(path)})),
    readText: path => run(path, async () => readerText((await input.read(path)).bytes, path)),
    readBytes: (path, maxBytes) => run(path, async () => (await input.read(path, maxBytes)).bytes.slice()),
    close() {
      closed = true;
      closing ??= Promise.allSettled([...pending]).then(() => {carriers.clear(); input.clear();});
      return closing;
    },
  };
}
