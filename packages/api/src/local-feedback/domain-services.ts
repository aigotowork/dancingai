/** @aiPurpose Bind public review, fixed-reader and decision services to the original directory grant and write lane. */
import type {FileFeedback} from '@dancingai/feedback/node';
import {createCurrentFeedbackSharing} from '@dancingai/feedback/sharing';
import {openFileFeedbackStore, fileFeedbackRef} from '@dancingai/feedback/storage/files';
import {createFeedbackShareStore} from '@dancingai/feedback/storage/sharing';
import {currentRecordLocation} from '@dancingai/feedback/model';
import type {CurrentBytesStore, CurrentFailure} from '@dancingai/feedback/model';
import type {LocalFeedbackBinding, LocalFeedbackDomainResult, LocalFeedbackOperations} from './contract.js';
import {localFeedbackContract} from './contract.js';
import {checkedWireValue} from './schema/wire.js';

type DomainOperations = Pick<LocalFeedbackOperations, 'createReview' | 'setReviewMembers' | 'reviewMembers' | 'previewShare' | 'submitShare' | 'readShare' | 'readShareAsset' | 'observeDecision' | 'readHandling' | 'compareDecision' | 'reportHandling' | 'decideHandling'>;
type Authority = {
  feedback: FileFeedback; scope: LocalFeedbackBinding;
  check(write?: boolean): Promise<void>;
  address(value: string): string;
  attempt<T>(method: string, input: {requestId: string}, run: () => Promise<T>): Promise<T>;
};
const failure = (error: unknown, address: string): CurrentFailure => ({code: 'out_of_scope', address, message: error instanceof Error ? error.message : String(error)});

/** @aiPurpose Compose only public domain ports under the same current owner. @aiUsage Every borrowed read/effect rechecks admission; the enclosing binding drains calls before closing the owner. No private share format is interpreted here. */
export function localFeedbackDomainServices(authority: Authority): DomainOperations {
  const {feedback, scope, check, address, attempt} = authority, files = openFileFeedbackStore(feedback.workspace);
  async function admit(value: string, write = false) {await check(write); address(value);}
  function destination(value: string) {
    address(value);
    const location = currentRecordLocation(value);
    if (location.field.length || scope.directory !== '.' && !location.file.startsWith(scope.directory + '/')) throw new Error('Destination must be a standalone file in the selected directory or subtree');
  }
  const readResource: FileFeedback['readResource'] = async (value, options) => {
    try {
      await admit(value);
      const descriptor = await feedback.describeResource(value);
      if (!descriptor.ok) return descriptor;
      if (descriptor.value.location.kind === 'file') address(descriptor.value.location.file);
      await check();
      const result = await feedback.readResource(value, options); await check();
      if (result.ok && result.value.state === 'bytes' && result.value.file !== undefined) address(result.value.file);
      return result;
    } catch (error) {return {ok: false, error: failure(error, value)};}
  };
  const bytes: CurrentBytesStore = {
    async readBytes(value, limit) {
      try {await admit(value); const result = await files.readBytes(value, limit); await check(); return result;}
      catch (error) {return {ok: false, error: failure(error, value)};}
    },
    async createBytes(value, content, limit) {
      try {await admit(value, true); destination(value);} catch (error) {return {ok: false, effect: 'none', error: failure(error, value)};}
      return files.createBytes(value, content, limit);
    },
  };
  const sharing = createCurrentFeedbackSharing({source: {source: feedback.workspace.root, resolveReference: feedback.paths.reference,
    queries: {
      async read(value, options) {await admit(value); const result = await feedback.service.queries.read(value, options); await check(); return result;},
      async responses(value, options) {await admit(value); const result = await feedback.service.queries.responses(value, options); await check(); return result;},
    }, resources: {readResource}}, store: createFeedbackShareStore({bytes})});
  const decisions = feedback.decisionsWithAdmission(async operation => {
    await admit(operation.address, operation.kind === 'create' || operation.kind === 'setStatus');
    if (operation.kind === 'create') destination(operation.address);
    if (operation.file) address(operation.file);
  });
  async function mutation<I extends {requestId: string}, R>(method: string, input: I, validate: () => void, run: () => Promise<R>): Promise<LocalFeedbackDomainResult<R, I>> {
    const originalRequest = structuredClone(input), originalScope = structuredClone(scope);
    return attempt(method, originalRequest, async () => {
      try {await check(true); validate();} catch (error) {return {state: 'refused', effect: 'none', message: String(error), scope: originalScope, originalRequest};}
      try {return {state: 'returned', result: await run(), scope: originalScope, originalRequest};}
      catch {return {state: 'unknown', scope: originalScope, originalRequest};}
    });
  }
  function members(values: string[]) {if (values.length > 200) throw new Error('Select at most 200 ordered members'); values.forEach(address);}
  function selection(value: Parameters<DomainOperations['previewShare']>[0]) {if (value.kind === 'review') address(value.address); else members(value.addresses);}
  function basis(value: Parameters<DomainOperations['compareDecision']>[0]['basis']) {
    address(value.feedback.address); if (value.processing) address(value.processing.address);
    value.selectedMaterials.forEach(address);
    for (const material of value.materials) {address(material.owner); if (material.address) address(material.address); if (material.content.state === 'verified' && 'file' in material.content) address(material.content.file);}
  }
  async function returned<M extends keyof DomainOperations>(method: M, result: Promise<unknown>): Promise<Awaited<ReturnType<DomainOperations[M]>>> {
    // Legacy provider values admit readonly JSON arrays; validate and preserve the exact value.
    return checkedWireValue(localFeedbackContract[method]['~orpc'].outputSchema!, await result) as Awaited<ReturnType<DomainOperations[M]>>;
  }
  return {
    createReview: input => mutation('createReview', input, () => {destination(input.address); members(input.members);}, () => feedback.service.create(input.address,
      {metadata: {schema: 'feedback-review', description: input.title, members: input.members.map(value => fileFeedbackRef(input.address, value)), ...(input.author === undefined ? {} : {author: input.author})}, content: input.content})),
    setReviewMembers: input => mutation('setReviewMembers', input, () => {address(input.address); members(input.members);}, () => feedback.service.setMembers(input.address, input.members.map(value => fileFeedbackRef(input.address, value)))),
    async reviewMembers(input) {await admit(input.address); return returned('reviewMembers', feedback.records.reviewMembers(input.address, input.limit === undefined ? {} : {limit: input.limit}));},
    async previewShare(input) {selection(input); return returned('previewShare', sharing.preview(input));},
    submitShare: input => returned('submitShare', mutation('submitShare', input, () => {destination(input.destination); selection(input.selection);}, () => sharing.submit(input as Parameters<typeof sharing.submit>[0]))),
    async readShare(input) {await admit(input.address); return returned('readShare', sharing.reader.read(input.address, input.expectedDigest));},
    async readShareAsset(input) {
      await admit(input.address);
      const result = await sharing.reader.readAsset({address: input.address, digest: input.digest}, input.asset);
      return result.ok ? {ok: true, value: {base64: Buffer.from(result.value).toString('base64'), byteLength: result.value.byteLength}} : result;
    },
    async observeDecision(input) {address(input.feedback); if (input.processing) address(input.processing); input.materials?.forEach(address); return returned('observeDecision', decisions.observe(input as Parameters<typeof decisions.observe>[0]));},
    async readHandling(input) {await admit(input.address); return returned('readHandling', decisions.read(input.address));},
    async compareDecision(input) {basis(input.basis); return returned('compareDecision', decisions.compare(input.basis as Parameters<typeof decisions.compare>[0]));},
    reportHandling: input => returned('reportHandling', mutation('reportHandling', input, () => {destination(input.address); basis(input.basis);}, () => decisions.report(input as Parameters<typeof decisions.report>[0]))),
    decideHandling: input => returned('decideHandling', mutation('decideHandling', input, () => {destination(input.address); basis(input.basis);}, () => decisions.decide(input as Parameters<typeof decisions.decide>[0]))),
  };
}
