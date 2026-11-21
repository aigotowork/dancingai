/** Bind all public operations to the original common Service. No listener, store or replay is created here. */
import {implement} from '@orpc/server';
import type {Router, UnlaziedRouter} from '@orpc/server';
import {feedbackContract as contract} from '../contract/index.js';
import type {FeedbackInputs} from '../contract/index.js';
import type {z} from 'zod';
import type {Feedback} from '../composition/contracts.js';
import type {CreationAdmission, DecisionAdmission} from '../services/facade-contracts.js';
import type {CurrentQueryOptions} from '../services/contracts.js';
import type {FeedbackObservationOptions} from '../services/observation/contracts.js';
import {createCurrentShareResponses} from '../services/sharing/responses/service.js';

type OperationPaths<T> = {[K in keyof T & string]: T[K] extends {'~orpc': unknown} ? K : `${K}.${OperationPaths<T[K]>}`}[keyof T & string];
export type FeedbackOperation = OperationPaths<typeof contract>;
/** Keep the full contract and initial host context while naming the eager public router boundary. */
export type FeedbackRouter<TContext extends object = Record<never, never>> = UnlaziedRouter<Router<typeof contract, TContext>>;
export type FeedbackContractBinding<TContext extends object> = {
  feedback: Feedback | ((context: TContext) => Feedback | Promise<Feedback>);
  authorize?: (request: {operation: FeedbackOperation; input: unknown; context: TContext; feedback: Feedback}) => void | Promise<void>;
  creationAdmission?: (context: TContext, operation: Parameters<CreationAdmission>[0]) => Promise<void>;
  decisionAdmission?: (context: TContext, operation: Parameters<DecisionAdmission>[0]) => Promise<void>;
  discussionAdmission?: (context: TContext, address: string) => boolean | Promise<boolean>;
  /** Borrow native progress observers from the host context; callbacks never enter the wire schema. */
  queryOptions?: (context: TContext) => Pick<CurrentQueryOptions, 'onProgress'>;
  /** Supply effective authority identity and per-candidate admission; neither is accepted from caller JSON. */
  conversationOptions?: (context: TContext) => import('../services/conversation-contracts.js').FeedbackConversationOptions;
  observationOptions?: (context: TContext) => Omit<FeedbackObservationOptions, 'signal'>;
  /** The composition owner wraps the entire admitted call, including asynchronous host admission, in its drain. */
  run?: <T>(operation: () => Promise<T>) => Promise<T>;
};

export function bindFeedbackContract<TContext extends object = Record<never, never>>(binding: FeedbackContractBinding<TContext>): FeedbackRouter<TContext> {
  const os = implement(contract).$context<TContext>();
  async function invoke<S extends z.ZodType>(procedure: {'~orpc': {outputSchema?: S}}, operation: FeedbackOperation, input: unknown, context: TContext,
    action: (feedback: Feedback) => unknown | Promise<unknown>): Promise<z.output<S>> {
    const execute = async () => {
      const feedback = typeof binding.feedback === 'function' ? await binding.feedback(context) : binding.feedback;
      await binding.authorize?.({operation, input, context, feedback});
      // Map internal native payloads through the public value schema, retaining all declared effects and evidence.
      const value = await action(feedback);
      // Query evidence may contain explicit undefined optional fields. Match JSON transport omission locally, too.
      return procedure['~orpc'].outputSchema!.parse(JSON.parse(JSON.stringify(value)));
    };
    return binding.run ? binding.run(execute) : execute();
  }
  const creation = (feedback: Feedback, context: TContext) => binding.creationAdmission
    ? feedback.creationWithAdmission(operation => binding.creationAdmission!(context, operation))
    : {create: feedback.service.create, createAnnotation: feedback.createAnnotation};
  const decisions = (feedback: Feedback, context: TContext) => binding.decisionAdmission
    ? feedback.decisionsWithAdmission(operation => binding.decisionAdmission!(context, operation)) : feedback.decisions;
  const shareResponses = (feedback: Feedback) => createCurrentShareResponses({source: feedback.sharing.source, fixed: feedback.sharing.reader, current: feedback.shareResponses});
  const queryOptions = <T extends CurrentQueryOptions>(input: T | undefined, context: TContext) => ({...binding.queryOptions?.(context), ...input});
  const importBatch = (batch: FeedbackInputs['importing']['preview']['batch']) => ({...batch, records: batch.records.map(record => ({...record,
    material: record.material.state === 'bytes' ? {...record.material, bytes: Uint8Array.from(record.material.bytes)} : record.material}))});
  const conversationOptions = (context: TContext): import('../services/conversation-contracts.js').FeedbackConversationOptions => binding.conversationOptions?.(context) ?? ({admit: async (operation: {kind: string; address: string}) => {
    if (operation.kind !== 'read') await binding.creationAdmission?.(context, {kind: 'create', address: operation.address});
    if (binding.discussionAdmission && !await binding.discussionAdmission(context, operation.address)) throw new Error('Conversation address is outside the admitted scope.');
  }});
  return os.router({
    conversations: {
      create: os.conversations.create.handler(({input, context}) => invoke(contract.conversations.create, 'conversations.create', input, context, f => f.conversations.create(input, conversationOptions(context)))),
      append: os.conversations.append.handler(({input, context}) => invoke(contract.conversations.append, 'conversations.append', input, context, f => f.conversations.append(input, conversationOptions(context)))),
      submit: os.conversations.submit.handler(({input, context}) => invoke(contract.conversations.submit, 'conversations.submit', input, context, f => f.conversations.submit(input, conversationOptions(context)))),
      reply: os.conversations.reply.handler(({input, context}) => invoke(contract.conversations.reply, 'conversations.reply', input, context, f => f.conversations.reply(input, conversationOptions(context)))),
      lookup: os.conversations.lookup.handler(({input, context}) => invoke(contract.conversations.lookup, 'conversations.lookup', input, context, f => f.conversations.lookup(input, conversationOptions(context)))),
      read: os.conversations.read.handler(({input, context}) => invoke(contract.conversations.read, 'conversations.read', input, context, f => f.conversations.read(input, conversationOptions(context)))),
      list: os.conversations.list.handler(({input, context}) => invoke(contract.conversations.list, 'conversations.list', input, context, f => f.conversations.list(input, conversationOptions(context)))),
    },
    observeCurrent: os.observeCurrent.handler(({input, context, signal}) => invoke(contract.observeCurrent, 'observeCurrent', input, context,
      f => f.observeCurrent(input, {...binding.observationOptions?.(context), ...(signal ? {signal} : {})}))),
    info: os.info.handler(({input, context}) => invoke(contract.info, 'info', input, context, f => ({workspace: f.workspace, readingScope: f.readingScope, storage: f.storage}))),
    records: {
      read: os.records.read.handler(({input, context}) => invoke(contract.records.read, 'records.read', input, context, f => f.service.queries.read(input.address, queryOptions(input.options, context)))),
      create: os.records.create.handler(({input, context}) => invoke(contract.records.create, 'records.create', input, context, f => creation(f, context).create(input.address, input.draft))),
      edit: os.records.edit.handler(({input, context}) => invoke(contract.records.edit, 'records.edit', input, context, f => f.service.edit(input.address, input.patch))),
      setStatus: os.records.setStatus.handler(({input, context}) => invoke(contract.records.setStatus, 'records.setStatus', input, context, f => f.service.setStatus(input.address, input.status))),
      setMembers: os.records.setMembers.handler(({input, context}) => invoke(contract.records.setMembers, 'records.setMembers', input, context, f => f.service.setMembers(input.address, input.members))),
      remove: os.records.remove.handler(({input, context}) => invoke(contract.records.remove, 'records.remove', input, context, f => f.service.remove(input.address))),
      summaries: os.records.summaries.handler(({input, context}) => invoke(contract.records.summaries, 'records.summaries', input, context, f => f.service.queries.summaries(input.selection, queryOptions(input.options, context)))),
    },
    annotations: {
      create: os.annotations.create.handler(({input, context}) => invoke(contract.annotations.create, 'annotations.create', input, context, f => creation(f, context).createAnnotation(input))),
      forFile: os.annotations.forFile.handler(({input, context}) => invoke(contract.annotations.forFile, 'annotations.forFile', input, context, f => f.service.queries.forFile(input.file, queryOptions(input.options, context)))),
      forProject: os.annotations.forProject.handler(({input, context}) => invoke(contract.annotations.forProject, 'annotations.forProject', input, context, f => f.service.queries.forProject(queryOptions(input.options, context)))),
      fileContext: os.annotations.fileContext.handler(({input, context}) => invoke(contract.annotations.fileContext, 'annotations.fileContext', input, context, f => f.service.queries.fileContext(input.file, queryOptions(input.options, context)))),
    },
    discussion: {
      read: os.discussion.read.handler(({input, context}) => invoke(contract.discussion.read, 'discussion.read', input, context, f => f.service.queries.discussion(input.address, queryOptions(input.options, context)))),
      reply: os.discussion.reply.handler(({input, context}) => invoke(contract.discussion.reply, 'discussion.reply', input, context, f => f.createReply(input))),
      responses: os.discussion.responses.handler(({input, context}) => invoke(contract.discussion.responses, 'discussion.responses', input, context, f => f.service.queries.responses(input.to, queryOptions(input.options, context)))),
      root: os.discussion.root.handler(({input, context}) => invoke(contract.discussion.root, 'discussion.root', input, context, f => f.discussionRoot(input.address, binding.discussionAdmission ? address => binding.discussionAdmission!(context, address) : undefined))),
    },
    reviews: {members: os.reviews.members.handler(({input, context}) => invoke(contract.reviews.members, 'reviews.members', input, context, f => f.service.queries.reviewMembers(input.review, queryOptions(input.options, context))))},
    directory: {list: os.directory.list.handler(({input, context}) => invoke(contract.directory.list, 'directory.list', input, context, f => f.listDirectory({...binding.queryOptions?.(context), ...input})))},
    materials: {read: os.materials.read.handler(({input, context}) => invoke(contract.materials.read, 'materials.read', input, context, f => f.materials(input.address, input.options)))},
    resources: {
      import: os.resources.import.handler(({input, context}) => invoke(contract.resources.import, 'resources.import', input, context, f => f.importResource({...input, bytes: Uint8Array.from(input.bytes)}))),
      describe: os.resources.describe.handler(({input, context}) => invoke(contract.resources.describe, 'resources.describe', input, context, f => f.describeResource(input.address))),
      read: os.resources.read.handler(({input, context}) => invoke(contract.resources.read, 'resources.read', input, context, async f => {
        const result = await f.readResource(input.address, input.options);
        return result.ok && result.value.state === 'bytes' ? {...result, value: {...result.value, bytes: Array.from(result.value.bytes)}} : result;
      })),
      list: os.resources.list.handler(({input, context}) => invoke(contract.resources.list, 'resources.list', input, context, f => f.resources(input.owner))),
      attach: os.resources.attach.handler(({input, context}) => invoke(contract.resources.attach, 'resources.attach', input, context, f => f.attachResource(input.owner, input.resource))),
      detach: os.resources.detach.handler(({input, context}) => invoke(contract.resources.detach, 'resources.detach', input, context, f => f.detachResource(input.owner, input.resource))),
    },
    sharing: {
      preview: os.sharing.preview.handler(({input, context}) => invoke(contract.sharing.preview, 'sharing.preview', input, context, f => f.sharing.preview(input.selection))),
      submit: os.sharing.submit.handler(({input, context}) => invoke(contract.sharing.submit, 'sharing.submit', input, context, f => f.sharing.submit(input))),
      read: os.sharing.read.handler(({input, context}) => invoke(contract.sharing.read, 'sharing.read', input, context, f => f.sharing.reader.read(input.address, input.expectedDigest))),
      readAsset: os.sharing.readAsset.handler(({input, context}) => invoke(contract.sharing.readAsset, 'sharing.readAsset', input, context, async f => {
        const result = await f.sharing.reader.readAsset(input.reference, input.asset);
        return result.ok ? {...result, value: Array.from(result.value)} : result;
      })),
    },
    shareResponses: {
      readTarget: os.shareResponses.readTarget.handler(({input, context}) => invoke(contract.shareResponses.readTarget, 'shareResponses.readTarget', input, context, f => f.shareResponses.readTarget(input.address))),
      append: os.shareResponses.append.handler(({input, context}) => invoke(contract.shareResponses.append, 'shareResponses.append', input, context, f => f.shareResponses.append(input))),
      preview: os.shareResponses.preview.handler(({input, context}) => invoke(contract.shareResponses.preview, 'shareResponses.preview', input, context, f => shareResponses(f).preview(input))),
      import: os.shareResponses.import.handler(({input, context}) => invoke(contract.shareResponses.import, 'shareResponses.import', input, context, f => shareResponses(f).import(input))),
    },
    importing: {
      preview: os.importing.preview.handler(({input, context}) => invoke(contract.importing.preview, 'importing.preview', input, context, f => f.importing.preview({...input, batch: importBatch(input.batch)}))),
      submit: os.importing.submit.handler(({input, context}) => invoke(contract.importing.submit, 'importing.submit', input, context, f => f.importing.submit({...input, batch: importBatch(input.batch)}))),
    },
    decisions: {
      observe: os.decisions.observe.handler(({input, context}) => invoke(contract.decisions.observe, 'decisions.observe', input, context, f => decisions(f, context).observe(input))),
      read: os.decisions.read.handler(({input, context}) => invoke(contract.decisions.read, 'decisions.read', input, context, f => decisions(f, context).read(input.address))),
      compare: os.decisions.compare.handler(({input, context}) => invoke(contract.decisions.compare, 'decisions.compare', input, context, f => decisions(f, context).compare(input.basis))),
      report: os.decisions.report.handler(({input, context}) => invoke(contract.decisions.report, 'decisions.report', input, context, f => decisions(f, context).report(input))),
      decide: os.decisions.decide.handler(({input, context}) => invoke(contract.decisions.decide, 'decisions.decide', input, context, f => decisions(f, context).decide(input))),
    },
    paths: {
      relative: os.paths.relative.handler(({input, context}) => invoke(contract.paths.relative, 'paths.relative', input, context, f => f.paths.relative(input.absolutePath))),
      place: os.paths.place.handler(({input, context}) => invoke(contract.paths.place, 'paths.place', input, context, f => f.paths.place(input))),
      sibling: os.paths.sibling.handler(({input, context}) => invoke(contract.paths.sibling, 'paths.sibling', input, context, f => f.paths.sibling(input))),
      resolve: os.paths.resolve.handler(({input, context}) => invoke(contract.paths.resolve, 'paths.resolve', input, context, f => f.paths.resolve(input.input, input.directory))),
      reference: os.paths.reference.handler(({input, context}) => invoke(contract.paths.reference, 'paths.reference', input, context, f => f.paths.reference(input.owner, input.ref, input.directory))),
      handoff: os.paths.handoff.handler(({input, context}) => invoke(contract.paths.handoff, 'paths.handoff', input, context, f => f.handoff(input.address, input.directory))),
    },
  });
}
