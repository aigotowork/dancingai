/** @aiPurpose Select a binding once and expose one business surface with explicit ownership. */
import {openCurrentFileFeedback} from '../bindings/files/retained.js';
import {createFileFeedbackSharing} from '../bindings/files/sharing.js';
import {feedbackLifetime} from './lifetime.js';
import type {CurrentFileFeedback} from '../bindings/files/file-composition.js';
import type {CurrentQueryObservation} from '../services/contracts.js';
import type {Feedback, FeedbackInput, FeedbackOwner, FileFeedback, FileFeedbackInput, FileFeedbackOwner, NodeFeedbackBindings, SqliteFeedbackInput} from './contracts.js';

export function createFeedback(input: FileFeedbackInput): Promise<FileFeedbackOwner>;
export function createFeedback(input: FeedbackInput, bindings?: NodeFeedbackBindings): Promise<FeedbackOwner>;
export async function createFeedback(input: FeedbackInput, bindings?: NodeFeedbackBindings): Promise<FeedbackOwner | FileFeedbackOwner> {
  if (!input || !input.storage) throw new Error('Feedback requires an explicit storage selection.');
  if (input.storage.kind === 'sqlite') {
    const {openSqliteFeedback} = await import('../bindings/sqlite/node.js');
    return openSqliteFeedback(input as SqliteFeedbackInput, bindings);
  }
  if (input.storage.kind !== 'files') throw new Error('Unsupported Feedback storage kind.');
  if (bindings?.bytes) throw new Error('Byte provider injection requires SQLite storage.');
  const {storage: _storage, ...files} = input;
  const owner = await openCurrentFileFeedback(files), lifetime = feedbackLifetime(), observationStop = new AbortController();
  let generation = 0;
  const facade = (value: CurrentFileFeedback): FileFeedback => {
    const selected = generation;
    const checkGeneration = () => {if (generation !== selected) throw new Error('Feedback configuration changed; bind a new facade.');};
    const check = () => {lifetime.assertOpen(); checkGeneration();};
    const guard = <A extends unknown[], R>(operation: (...args: A) => Promise<R>) => (...args: A) => lifetime.run(() => {checkGeneration(); return operation(...args);});
    const sharing = createFileFeedbackSharing({feedback: value});
    const share = <T>(action: () => Promise<T>) => lifetime.run(async () => {checkGeneration(); return action();});
    const decisions = (selected: CurrentFileFeedback['decisions']) => ({observe: guard(selected.observe), read: guard(selected.read), compare: guard(selected.compare), report: guard(selected.report), decide: guard(selected.decide)});
    const queries = value.service.queries;
    const service = {...value.service, create: guard(value.service.create), edit: guard(value.service.edit), setStatus: guard(value.service.setStatus), setMembers: guard(value.service.setMembers), remove: guard(value.service.remove),
      queries: {read: guard(queries.read), discussion: guard(queries.discussion), summaries: guard(queries.summaries), forFile: guard(queries.forFile), forProject: guard(queries.forProject),
        fileContext: guard(queries.fileContext), reviewMembers: guard(queries.reviewMembers), responses: guard(queries.responses)}};
    const observeCurrent: Feedback['observeCurrent'] = (request, options = {}) => lifetime.run(async (): ReturnType<Feedback['observeCurrent']> => {
      checkGeneration();
      const result = await value.observeCurrent(request, {...options,
        signal: options.signal ? AbortSignal.any([options.signal, observationStop.signal]) : observationStop.signal});
      return observationStop.signal.aborted ? {state: 'error', code: 'closed', message: 'Current observation owner is closed.'} : result;
    });
    const conversationOptions = (options: Parameters<Feedback['conversations']['submit']>[1]) => ({...options,
      async admit(operation: Parameters<NonNullable<NonNullable<typeof options>['admit']>>[0]) {checkGeneration(); await options?.admit?.(operation); checkGeneration();}});
    const conversations: Feedback['conversations'] = {read: guard(value.conversations.read), readMembers: guard(value.conversations.readMembers), list: guard(value.conversations.list), lookup: guard(value.conversations.lookup),
      create: (input, options) => guard(value.conversations.create)(input, conversationOptions(options)), append: (input, options) => guard(value.conversations.append)(input, conversationOptions(options)), submit: (input, options) => guard(value.conversations.submit)(input, conversationOptions(options)), reply: (input, options) => guard(value.conversations.reply)(input, conversationOptions(options))};
    return {...value, conversations, storage: {kind: 'files'}, service, records: {read: service.queries.read, reviewMembers: service.queries.reviewMembers},
      observeCurrent,
      createAnnotation: guard(value.createAnnotation), createReply: guard(value.createReply), listDirectory: guard(value.listDirectory), materials: guard(value.materials),
      importResource: guard(value.importResource), describeResource: guard(value.describeResource), readResource: guard(value.readResource), resources: guard(value.resources), attachResource: guard(value.attachResource), detachResource: guard(value.detachResource),
      creationWithAdmission: admit => {
        const selected = value.creationWithAdmission(async operation => {checkGeneration(); await admit(operation); checkGeneration();});
        return {create: guard(selected.create), createAnnotation: guard(selected.createAnnotation)};
      },
      discussionRoot: guard(value.discussionRoot), decisions: decisions(value.decisions), decisionsWithAdmission: admit => decisions(value.decisionsWithAdmission(admit)),
      observeDiscussionAncestors: (input, options) => lifetime.run(async () => {
        checkGeneration();
        const signal = options.signal ? AbortSignal.any([options.signal, observationStop.signal]) : observationStop.signal;
        const result = await value.observeDiscussionAncestors(input, {...options, signal});
        signal.throwIfAborted();
        checkGeneration();
        return result;
      }),
      importing: {preview: guard(value.importing.preview), submit: guard(value.importing.submit)},
      shareResponses: {readTarget: guard(value.shareResponses.readTarget), append: guard(value.shareResponses.append)},
      handoff(address, directory) {check(); return {...value.handoff(address, directory), storage: {kind: 'files'}};},
      sharing: {get source() {check(); return sharing.source;}, preview: selection => share(() => sharing.preview(selection)), submit: request => share(() => sharing.submit(structuredClone(request))),
        reader: {read: (...args) => share(() => sharing.reader.read(...args)), readAsset: (...args) => share(() => sharing.reader.readAsset(...args))}},
    };
  };
  const current = facade(owner);
  let termination: Promise<void> | undefined;
  const close = () => {observationStop.abort(); return lifetime.close(() => termination ?? owner.close());};
  return {...owner, ...current,
    invalidate: (...args) => lifetime.run(() => owner.invalidate(...args)), reconcile: (...args) => lifetime.run(() => owner.reconcile(...args)),
    readInputs: (...args) => lifetime.run(() => owner.readInputs(...args)), exportInputs: (...args) => lifetime.run(() => owner.exportInputs(...args)),
    bind: (next: FeedbackInput, observed?: (view: string, observation: CurrentQueryObservation, maintained: boolean) => void): Promise<Feedback> => lifetime.run(async () => {
      if (next.storage.kind !== 'files') throw new Error('Changing storage requires a new Feedback owner.');
      const {storage: _selected, ...configuration} = next;
      const value = await owner.bind(configuration, observed); generation++;
      return facade(value);
    }),
    close,
    terminateReads: () => {termination ??= owner.terminateReads(); return close();},
  };
}
