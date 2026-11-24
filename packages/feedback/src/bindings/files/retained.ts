/** @aiPurpose Own one lazy xschema index while exact reads run independently through Storage. */
import {currentRecordLocation} from '../../model/model/index.js';
import {randomUUID} from 'node:crypto';
import {createFeedbackCurrentObserver} from '../../services/observation/observer.js';
import {readFileCurrentWork} from './query/observation/read.js';
import type {CurrentViewObserver} from './query/facade.js';
import type {CurrentDocumentWriter} from '../../model/model/index.js';
import type {QueryError} from '@icomment/xschema';
import type {ContextConsistency, ContextHint, ContextSqlResult, MaintainedQueryContext, ReconcileResult} from '@icomment/xschema/contexts';
import type {CurrentFeedbackQueries, CurrentQueryObservation, CurrentQueryOptions, CurrentQueryProgress} from '../../services/contracts.js';
import {prepareFileFeedback, composeFileFeedback, type CurrentFileFeedback, type CurrentFileFeedbackInput} from './file-composition.js';
import type {CurrentFileFeedbackOwner} from './owner-contracts.js';
import {withDirectReader} from './direct.js';
import type {CurrentDirectoryQuery} from '../../services/creation-contracts.js';

type Prepared = Awaited<ReturnType<typeof prepareFileFeedback>>;
type Epoch = {identity: string; observationEpoch: string; observers: Set<ReturnType<typeof createFeedbackCurrentObserver>>; prepared: Prepared; input: CurrentFileFeedbackInput; context?: MaintainedQueryContext; pending: Set<string>; unknown: boolean; initialViewAccepted: boolean; revoked: boolean};
const within = (path: string, root: string) => root === '.' || path === root || path.startsWith(root + '/');
const included = (path: string, scope: {include: readonly string[]; exclude?: readonly string[]}) => scope.include.some(root => within(path, root)) && !(scope.exclude ?? []).some(root => within(path, root));
const notify = (callback: CurrentQueryOptions['onProgress'], value: CurrentQueryProgress) => {
  try {const result: unknown = callback?.(value); if (result) void Promise.resolve(result).catch(() => undefined);} catch { /* Observation cannot fail a read. */ }
};

/** @aiPurpose Construct the only production Node owner without initializing an index. */
export async function openCurrentFileFeedback(input: CurrentFileFeedbackInput): Promise<CurrentFileFeedbackOwner> {
  const owner = new FileFeedbackOwner();
  const facade = await owner.bind(input);
  return {...facade, bind: owner.bind.bind(owner), invalidate: owner.invalidate.bind(owner), reconcile: owner.reconcile.bind(owner),
    readInputs: owner.readInputs.bind(owner), exportInputs: owner.exportInputs.bind(owner), close: owner.close.bind(owner), terminateReads: owner.terminateReads.bind(owner)};
}

class FileFeedbackOwner {
  private epoch?: Epoch;
  private queryLane: Promise<unknown> = Promise.resolve();
  private bindLane: Promise<unknown> = Promise.resolve();
  private readonly active = new Set<Promise<unknown>>();
  private closing?: Promise<void>;
  private abandoned = false;
  private writes = 0;
  private terminalClose?: Promise<void>;

  private admit<T>(action: () => Promise<T>, kind: 'read' | 'write' | 'query' = 'read'): Promise<T> {
    if (this.closing || this.abandoned) return Promise.reject(new Error('Current-file Feedback owner is closed.'));
    if (kind === 'write') this.writes++;
    const execute = () => {if (this.abandoned && kind !== 'write') throw new Error('Current-file Feedback reads have ended.'); return action();};
    const result = (kind === 'query' ? this.queryLane.then(execute) : Promise.resolve().then(execute)).finally(() => {
      this.active.delete(result);
      if (kind === 'write') {this.writes--; this.stopContextReads();}
    });
    if (kind === 'query') this.queryLane = result.catch(() => undefined);
    this.active.add(result);
    return result;
  }

  bind(input: CurrentFileFeedbackInput, observed?: (view: string, observation: CurrentQueryObservation, maintained: boolean) => void): Promise<CurrentFileFeedback> {
    const selected = structuredClone(input);
    const refresh = selected.query?.refresh;
    if (refresh !== undefined && (!refresh || typeof refresh !== 'object' || Array.isArray(refresh) ||
        Object.keys(refresh).some(key => key !== 'intervalMs') || !Number.isSafeInteger(refresh.intervalMs) || refresh.intervalMs < 0)) {
      return Promise.reject(new Error('Feedback refresh requires a nonnegative safe integer intervalMs.'));
    }
    const priorBind = this.bindLane;
    const result = this.admit(() => priorBind.then(async () => {
      const prepared = await prepareFileFeedback(selected);
      if (this.abandoned) throw new Error('Current-file Feedback reads have ended.');
      const identity = JSON.stringify({workspace: prepared.workspace, budgets: prepared.queryInput.budgets, query: selected.query,
        refresh: Object.hasOwn(selected.query ?? {}, 'refresh') ? selected.query?.refresh ?? null : 'default'});
      if (this.epoch?.identity !== identity || this.epoch.revoked) {
        const prior = this.epoch;
        if (prior) {prior.revoked = true; await Promise.all([...prior.observers].map(value => value.close())); await prior.context?.close('context_changed');}
        this.epoch = {identity, observationEpoch: randomUUID(), observers: new Set(), prepared, input: selected, pending: new Set(), unknown: false, initialViewAccepted: false, revoked: false};
      }
      return this.facade(this.epoch!, observed);
    }));
    this.bindLane = result.catch(() => undefined);
    return result;
  }

  private facade(epoch: Epoch, observed?: (view: string, observation: CurrentQueryObservation, maintained: boolean) => void): CurrentFileFeedback {
    const prepared = epoch.prepared;
    const valid = () => {if (this.epoch !== epoch || epoch.revoked) throw new Error('The original current-file configuration changed; bind a new facade.');};
    const guard = <A extends unknown[], R>(operation: (...args: A) => Promise<R>, kind: 'read' | 'write' = 'read') => (...args: A) => this.admit(async () => {
      valid(); const result = await operation(...args); if (kind === 'read') valid(); return result;
    }, kind);
    const direct = <T>(operation: Parameters<typeof withDirectReader<T>>[1]) =>
      this.admit(async () => {valid(); const value = await withDirectReader(prepared, operation); valid(); return value;});
    const indexed = <T>(operation: (queries: CurrentFeedbackQueries, observe: CurrentViewObserver) => Promise<T>, supplied?: CurrentQueryOptions, directory?: CurrentDirectoryQuery): Promise<T> => {
      const options = supplied ? {...supplied} : undefined;
      return this.admit(async () => {
      valid();
      if (options?.refresh !== undefined && options.refresh !== 'force') return {error: {code: 'invalid_request', message: 'Invalid context call options.'}} as T;
      // Only repair a context that was already failed when this read began; never replay this read's failure.
      const failed = epoch.context?.inspect().closed === 'failed' ? epoch.context : undefined;
      let observing = true;
      try {
      return await withDirectReader(prepared, async directReader => {
        const {currentFileQueries} = await import('./query/facade.js');
        let force = options?.refresh;
        let refusal: QueryError | undefined;
        const refused = (error: QueryError) => {if (force) refusal = error; return error;};
        const observeView: CurrentViewObserver = async (name, parameters, selection, signal) => {
          if (refusal) return refusal;
          valid();
          const context = await this.context(epoch, failed);
          const priorGeneration = context.inspect().generation;
          const progress = (phase: CurrentQueryProgress['phase']) => ({onProgress: options?.onProgress ? (value: CurrentQueryProgress['progress']) => {if (observing && !this.abandoned) notify(options.onProgress, {phase, view: name, progress: value});} : undefined});
          // Keep the complete configured owner population. Target predicates are SQL parameters,
          // and cannot narrow discovery to the target's physical directory.
          const paths = [...epoch.pending].filter(path => included(path, selection));
          const state = context.inspect();
          const manual = epoch.input.query?.refresh === undefined && Object.hasOwn(epoch.input.query ?? {}, 'refresh');
          const consistency: ContextConsistency = force || paths.length || epoch.unknown || state.quality === 'stale' || (!manual && !epoch.initialViewAccepted)
            ? {kind: 'current', verification: 'changes'}
            : {kind: 'indexed', onMissing: 'prepare', maintenance: manual ? 'none' : {maxAgeMs: epoch.input.query?.refresh?.intervalMs ?? 300000}};
          const answer = await context.queryView(name, {selection, parameters, consistency}, {...progress('view'), ...(signal ? {signal} : {})});
          if ('error' in answer) return refused(answer);
          if (answer.kind !== 'result') return refused({error: {code: answer.kind, message: 'The selected query has no accepted observation.'}});
          valid();
          // A successful partial publication also completes first-view verification; quality remains explicit.
          epoch.initialViewAccepted = true;
          if (!answer.stale && context.inspect().invalidationRevision === answer.invalidationRevision) {
            paths.forEach(path => epoch.pending.delete(path)); epoch.unknown = false;
          }
          force = undefined;
          const {kind: _kind, result, ...facts} = answer;
          const observation: CurrentQueryObservation = {...facts, ...(result.provenance.kind === 'query-input-reference' ? {inputReference: result.provenance.reference} : {}),
            ...('inputQuality' in result ? {inputQuality: result.inputQuality} : {})};
          observed?.(name, observation, priorGeneration !== answer.receipt.generation);
          return {...structuredClone(result) as ContextSqlResult, observation};
        };
        const queries = currentFileQueries({...prepared.queryInput,
      ...(directory ? {storageSelection: {directory: directory.directory, recursive: directory.recursive, pageAnchor: directory.pageAnchor, sourceBuild: directory.sourceBuild, locations: prepared.workspace.locations}} : {})}, observeView, directReader);
        const value = await operation(queries, observeView); valid(); return value;
      });
      } finally {observing = false;}
    }, 'query');
    };
    const observation = createFeedbackCurrentObserver(epoch.observationEpoch,
      request => indexed((_queries, observe) => readFileCurrentWork(prepared.queryInput, observe)(request), {refresh: 'force'}));
    epoch.observers.add(observation);
    const queries: CurrentFeedbackQueries = {
      read: (address, options) => direct(reader => reader.read(address, options)), reviewMembers: (address, options) => direct(reader => reader.reviewMembers(address, options)),
      discussion: async (address, options) => {const [record, responses] = await Promise.all([queries.read(address, options), queries.responses(address, options)]); return {record, responses};},
      summaries: (selection, options) => indexed(queries => queries.summaries(selection, options), options),
      forFile: (file, options) => indexed(queries => queries.forFile(file, options), options),
      forProject: options => indexed(queries => queries.forProject(options), options),
      fileContext: (file, options) => indexed(queries => queries.fileContext(file, options), options),
      responses: (address, options) => indexed(queries => queries.responses(address, options), options),
    };
    const changed = async <T>(address: string, action: () => Promise<T>) => {
      try {return await action();}
      finally {
        let path: string | undefined;
        try {path = currentRecordLocation(address).file;} catch { /* Original writer owns invalid addresses. */ }
        if (path && included(path, prepared.workspace.scan)) this.hint(epoch, {kind: 'paths', paths: [path]});
      }
    };
    const writer: CurrentDocumentWriter = {create: document => changed(document.address, () => prepared.files.create(document)),
      update: (address, patch) => changed(address, () => prepared.files.update(address, patch)), updateIf: (address, patch, expected) => changed(address, () => prepared.files.updateIf!(address, patch, expected)), remove: address => changed(address, () => prepared.files.remove(address))};
    const current = composeFileFeedback(prepared, queries, input => indexed(queries => queries.summaries({kind: 'records', ...(input.schema ? {schema: input.schema} : {})}, input), input, input), writer,
      {createAnnotation: (collection, draft) => changed(collection, () => prepared.files.createAnnotation(collection, draft))},
      {readBytes: prepared.files.readBytes.bind(prepared.files), createBytes: (address, content, limit) => changed(address, () => prepared.files.createBytes(address, content, limit))});
    const service = current.service;
    const guardedDecisions = (decisions: CurrentFileFeedback['decisions']): CurrentFileFeedback['decisions'] => ({observe: guard(decisions.observe), read: guard(decisions.read), compare: guard(decisions.compare),
      report: input => guard(decisions.report, 'write')(structuredClone(input)), decide: input => guard(decisions.decide, 'write')(structuredClone(input))});
    const conversationOptions = (options: Parameters<CurrentFileFeedback['conversations']['submit']>[1]) => ({...options,
      async admit(operation: Parameters<NonNullable<NonNullable<typeof options>['admit']>>[0]) {valid(); await options?.admit?.(operation); valid();}});
    const conversations: CurrentFileFeedback['conversations'] = {
      read: guard(current.conversations.read), readMembers: guard(current.conversations.readMembers), list: guard(current.conversations.list), lookup: guard(current.conversations.lookup),
      create: (input, options) => guard(current.conversations.create, 'write')(structuredClone(input), conversationOptions(options)),
      append: (input, options) => guard(current.conversations.append, 'write')(structuredClone(input), conversationOptions(options)),
      submit: (input, options) => guard(current.conversations.submit, 'write')(structuredClone(input), conversationOptions(options)),
      reply: (input, options) => guard(current.conversations.reply, 'write')(structuredClone(input), conversationOptions(options)),
    };
    return {...current, conversations, observeCurrent: observation.observe, discussionRoot: guard(current.discussionRoot), createAnnotation: guard(current.createAnnotation, 'write'), createReply: guard(current.createReply, 'write'),
      observeDiscussionAncestors: guard(current.observeDiscussionAncestors),
      creationWithAdmission: admit => {
        const selected = current.creationWithAdmission(async operation => {valid(); await admit(operation); valid();});
        return {create: (...args) => guard(selected.create, 'write')(...structuredClone(args)),
          createAnnotation: input => guard(selected.createAnnotation, 'write')(structuredClone(input))};
      },
      decisions: guardedDecisions(current.decisions), decisionsWithAdmission: admit => guardedDecisions(current.decisionsWithAdmission(admit)),
      shareResponses: {readTarget: guard(current.shareResponses.readTarget), append: input => guard(current.shareResponses.append, 'write')(structuredClone(input))},
      importing: {preview: input => guard(current.importing.preview)(structuredClone(input)), submit: input => guard(current.importing.submit, 'write')(structuredClone(input))},
      importResource: guard(current.importResource, 'write'), describeResource: guard(current.describeResource), readResource: guard(current.readResource), resources: guard(current.resources),
      attachResource: guard(current.attachResource, 'write'), detachResource: guard(current.detachResource, 'write'),
      listDirectory: guard(current.listDirectory), materials: guard(current.materials),
      service: {queries, create: guard(service.create, 'write'), edit: guard(service.edit, 'write'), setStatus: guard(service.setStatus, 'write'), setMembers: guard(service.setMembers, 'write'), remove: guard(service.remove, 'write')}};
  }

  private async context(epoch: Epoch, failed?: MaintainedQueryContext): Promise<MaintainedQueryContext> {
    const prior = epoch.context;
    if (!prior || prior === failed) {
      if (prior) {
        await prior.close();
        if (epoch.revoked || this.abandoned || this.closing) throw new Error('Original current-file query owner is unavailable.');
      }
      const [{openQueryContext}, {currentFileDefinitions}] = await Promise.all([import('@icomment/xschema/contexts'), import('./query/facade.js')]);
      const {refresh: _refresh, ...native} = epoch.input.query ?? {};
      const context = await openQueryContext(epoch.prepared.workspace.root, {definitions: currentFileDefinitions(), sourceCache: 'auto', ...native,
        boundary: epoch.prepared.queryInput.selection,
        policy: {ignore: epoch.prepared.workspace.scan.ignore, denied: [], symlinks: 'observe-only'},
        index: epoch.input.query?.index === 'memory' ? 'memory' : {storage: 'persistent', ...epoch.input.query?.index},
        limits: {max_queries: 256, ...epoch.input.query?.limits},
        // Original whole-root baseline: 132518 entries and 126248935 candidate bytes. Discovery is distinct from retained records.
        population: 'query', discovery: {max_entries: 250000, max_input_bytes: 256 * 1024 * 1024, ...epoch.input.query?.discovery},
        sourceAdmission: 'bounded-nontext', observation: 'required-facts', evidence: 'reference', accounting: 'partition-payload-v1',
        budgets: epoch.prepared.queryInput.budgets});
      if ('error' in context) throw new Error(context.error.message);
      if (epoch.revoked || this.abandoned || (prior && this.closing)) {await context.close(); throw new Error('Original current-file query owner is unavailable.');}
      epoch.context = context;
      if (prior) epoch.initialViewAccepted = false;
      else {
        // A first observation reads current source; pre-index changes require no additional maintenance.
        epoch.pending.clear(); epoch.unknown = false;
      }
      return context;
    }
    return prior;
  }
  private hint(epoch: Epoch, hint: ContextHint): void {
    if (epoch.revoked) return;
    if (hint.kind === 'policy_changed') {epoch.revoked = true; epoch.context?.invalidate(hint); return;}
    if (!epoch.context) return;
    const accepted = epoch.context.invalidate(hint);
    if ('error' in accepted) throw new Error(accepted.error.message);
    if (hint.kind === 'unknown') epoch.unknown = true;
    if (hint.kind === 'paths') {
      hint.paths.forEach(path => epoch.pending.add(path));
      if (epoch.pending.size > (epoch.input.query?.limits?.max_hint_paths ?? 256)) {epoch.pending.clear(); epoch.unknown = true; epoch.context.invalidate({kind: 'unknown'});}
    }
  }
  invalidate(hint: ContextHint = {kind: 'unknown'}): Promise<void> {
    return this.admit(async () => {
      const epoch = this.epoch; if (!epoch) return;
      this.hint(epoch, hint.kind === 'paths' ? {...hint, paths: hint.paths.filter(path => included(path, epoch.prepared.readingScope))} : hint);
    });
  }
  reconcile(options?: Parameters<MaintainedQueryContext['reconcile']>[0]): Promise<ReconcileResult | {kind: 'unobserved'}> {
    const {onProgress, ...selection} = options ?? {};
    return this.admit(async () => {
      const epoch = this.epoch;
      if (!epoch?.context?.inspect().receipt) return {kind: 'unobserved'};
      let observing = true;
      let answer: ReconcileResult;
      try {answer = await epoch.context.reconcile({...selection, ...(onProgress ? {onProgress: progress => {
        if (observing && !this.abandoned) notify(value => onProgress(value.progress), {phase: 'maintenance', view: 'reconcile', progress});
      }} : {})});}
      finally {observing = false;}
      if (!('error' in answer) && answer.kind === 'accepted') for (const path of epoch.pending) if (options?.paths ? options.paths.includes(path) : included(path, answer.receipt.selection)) epoch.pending.delete(path);
      return answer;
    }, 'query');
  }
  readInputs(...args: Parameters<MaintainedQueryContext['readInputs']>): Promise<ReturnType<MaintainedQueryContext['readInputs']>> {
    return this.admit(async () => this.epoch?.context ? this.epoch.context.readInputs(...args) : {error: {code: 'context_unavailable', message: 'Original index input detail is unavailable.'}});
  }
  exportInputs(...args: Parameters<MaintainedQueryContext['exportInputs']>): Promise<ReturnType<MaintainedQueryContext['exportInputs']>> {
    return this.admit(async () => this.epoch?.context ? this.epoch.context.exportInputs(...args) : {error: {code: 'context_unavailable', message: 'Original index input detail is unavailable.'}});
  }
  close(): Promise<void> {
    const observations = [...this.epoch?.observers ?? []].map(value => value.close());
    return this.closing ??= Promise.allSettled([...this.active, ...observations]).then(async () => {await this.terminalClose; await this.epoch?.context?.close(); if (this.epoch) this.epoch.revoked = true; this.epoch = undefined;});
  }
  terminateReads(): Promise<void> {this.abandoned = true; this.stopContextReads(); return this.close();}
  private stopContextReads() {if (this.abandoned && !this.writes && !this.terminalClose && this.epoch?.context) {this.terminalClose = this.epoch.context.close(); void this.terminalClose.catch(() => undefined);}}
}
