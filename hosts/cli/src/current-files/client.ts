/** Adapt original CLI presentation signatures to the official named-object Client. */
import {connectionOptions} from '@dancingai/cli/connection';
import {apiContract} from '@dancingai/api/contract';
import type {ApiClient, ApiConnection} from '@dancingai/api/contract';
import type {ApiConnectionOptions} from '@dancingai/api/sdk/node';
import type {FileFeedbackReadRecipeInput} from '@dancingai/cli/current-files';
import type {Feedback} from '@dancingai/feedback/node';
import type {CurrentShareResponses} from '@dancingai/feedback/sharing/responses';
import type {FileInvocation} from './arguments.js';

type Queries = Feedback['service']['queries'];
type Args<F> = F extends (...args: infer A) => unknown ? A : never;
type Native = ApiClient['feedback'];
/** Preserve each original host argument tuple and its corresponding official result. */
type Adapt<Local, Operation extends (...args: never[]) => unknown> = (...args: Args<Local>) => ReturnType<Operation>;
type QueryOperations = {
  read: Native['records']['read'];
  discussion: Native['discussion']['read'];
  summaries: Native['records']['summaries'];
  forFile: Native['annotations']['forFile'];
  forProject: Native['annotations']['forProject'];
  fileContext: Native['annotations']['fileContext'];
  reviewMembers: Native['reviews']['members'];
  responses: Native['discussion']['responses'];
};
type DecodedResource<Result> = Result extends {ok: true; value: infer Value}
  ? {ok: true; value: Value extends {state: 'bytes'; bytes: number[]} ? Omit<Value, 'bytes'> & {bytes: Uint8Array} : Value}
  : Result;

/** Public host facade: domain arguments, official Client results, and explicit byte conversion. */
export type FileRuntime = Awaited<ReturnType<Native['info']>> & {
  connectionMode: ApiConnectionOptions['mode'];
  recipeConnection: FileFeedbackReadRecipeInput['connection'];
  close: ApiConnection['close'];
  service: {queries: {[Key in keyof QueryOperations]: Adapt<Queries[Key], QueryOperations[Key]>}}
    & {[Key in 'create' | 'edit' | 'setStatus' | 'setMembers' | 'remove']: Adapt<Feedback['service'][Key], Native['records'][Key]>};
  paths: {[Key in keyof Feedback['paths']]: Adapt<Feedback['paths'][Key], Native['paths'][Key]>};
  handoff: Adapt<Feedback['handoff'], Native['paths']['handoff']>;
  createAnnotation: Adapt<Feedback['createAnnotation'], Native['annotations']['create']>;
  createReply: Adapt<Feedback['createReply'], Native['discussion']['reply']>;
  listDirectory: Adapt<Feedback['listDirectory'], Native['directory']['list']>;
  materials: Adapt<Feedback['materials'], Native['materials']['read']>;
  describeResource: Adapt<Feedback['describeResource'], Native['resources']['describe']>;
  resources: Adapt<Feedback['resources'], Native['resources']['list']>;
  importResource: Adapt<Feedback['importResource'], Native['resources']['import']>;
  readResource: (...args: Args<Feedback['readResource']>) => Promise<DecodedResource<Awaited<ReturnType<Native['resources']['read']>>>>;
  attachResource: Adapt<Feedback['attachResource'], Native['resources']['attach']>;
  detachResource: Adapt<Feedback['detachResource'], Native['resources']['detach']>;
  importing: {[Key in keyof Feedback['importing']]: Adapt<Feedback['importing'][Key], Native['importing'][Key]>};
  sharing: {[Key in 'preview' | 'submit']: Adapt<Feedback['sharing'][Key], Native['sharing'][Key]>};
  responses: {[Key in keyof CurrentShareResponses]: Adapt<CurrentShareResponses[Key], Native['shareResponses'][Key]>};
  decisions: {[Key in keyof Feedback['decisions']]: Adapt<Feedback['decisions'][Key], Native['decisions'][Key]>};
};

/** Own one API connection; command handlers receive only its client facade. */
export async function openFileClient(invocation: FileInvocation, local: () => Promise<Record<string, unknown>>): Promise<FileRuntime> {
  const {openApiClient} = await import('@dancingai/api/sdk/node');
  const values: Record<string, string | boolean | undefined> = {};
  for (const [name, value] of Object.entries(invocation.values)) if (!Array.isArray(value)) values[name] = value;
  const env = {...process.env,
    DANCINGAI_CONNECTION: process.env.ICOMMENT_CONNECTION ?? process.env.DANCINGAI_CONNECTION,
    DANCINGAI_CONNECTION_CONFIG: process.env.ICOMMENT_CONNECTION_CONFIG ?? process.env.DANCINGAI_CONNECTION_CONFIG};
  const config = await connectionOptions(values, env, local) as ApiConnectionOptions;
  const connection = await openApiClient(config);
  try {
    const client = connection.client.feedback;
    const info = await client.info({});
    const queries = {
      read: (address: string, options?: Args<Queries['read']>[1]) => client.records.read({address, ...queryInput(options)}),
      discussion: (address: string, options?: Args<Queries['discussion']>[1]) => client.discussion.read({address, ...queryInput(options)}),
      summaries: (selection: Args<Queries['summaries']>[0], options?: Args<Queries['summaries']>[1]) => client.records.summaries({selection, ...queryInput(options)}),
      forFile: (file: string, options?: Args<Queries['forFile']>[1]) => client.annotations.forFile({file, ...queryInput(options)}),
      forProject: (options?: Args<Queries['forProject']>[0]) => client.annotations.forProject(queryInput(options)),
      fileContext: (file: string, options?: Args<Queries['fileContext']>[1]) => client.annotations.fileContext({file, ...queryInput(options)}),
      reviewMembers: (review: string, options?: Args<Queries['reviewMembers']>[1]) => client.reviews.members({review, ...queryInput(options)}),
      responses: (to: string, options?: Args<Queries['responses']>[1]) => client.discussion.responses({to, ...queryInput(options)}),
    };
    return {...info, connectionMode: config.mode,
      recipeConnection: config.mode === 'remote' ? {...(config.endpoint !== undefined ? {endpoint: config.endpoint} : {origin: config.origin!}), ...(config.projectId ? {projectId: config.projectId} : {}),
        ...(config.spaceId ? {spaceId: config.spaceId} : {}),
        ...(typeof values['token-env'] === 'string' ? {tokenEnv: values['token-env']} : {}),
        ...(typeof values['native-token-env'] === 'string' ? {nativeTokenEnv: values['native-token-env']} : {}),
        ...(config.clientOrigin ? {clientOrigin: config.clientOrigin} : {})} : undefined,
      close: connection.close,
      service: {queries,
        create: (address: string, draft: Args<Feedback['service']['create']>[1]) => client.records.create(apiContract.feedback.records.create['~orpc'].inputSchema!.parse({address, draft})),
        edit: (address: string, patch: Args<Feedback['service']['edit']>[1]) => client.records.edit(apiContract.feedback.records.edit['~orpc'].inputSchema!.parse({address, patch})),
        setStatus: (address: string, status: string) => client.records.setStatus({address, status}),
        setMembers: (address: string, members: string[]) => client.records.setMembers({address, members}),
        remove: (address: string) => client.records.remove({address}),
      },
      paths: {
        relative: (absolutePath: string) => client.paths.relative({absolutePath}),
        resolve: (input: string, directory?: string) => client.paths.resolve({input, directory}),
        place: (input: Args<Feedback['paths']['place']>[0]) => client.paths.place(input),
        sibling: (input: Args<Feedback['paths']['sibling']>[0]) => client.paths.sibling(input),
        reference: (owner: string, ref: string, directory?: boolean) => client.paths.reference({owner, ref, directory}),
      },
      handoff: (address: string, directory?: string) => client.paths.handoff({address, directory}),
      createAnnotation: (input: Args<Feedback['createAnnotation']>[0]) => client.annotations.create(apiContract.feedback.annotations.create['~orpc'].inputSchema!.parse(input)),
      createReply: (input: Args<Feedback['createReply']>[0]) => client.discussion.reply(input),
      listDirectory: (input: Args<Feedback['listDirectory']>[0]) => {
        const {refresh, limit, recursive, schema, ...rest} = input;
        return client.directory.list({...rest,
          ...(refresh === undefined ? {} : {refresh}), ...(limit === undefined ? {} : {limit}),
          ...(recursive === undefined ? {} : {recursive}), ...(schema === undefined ? {} : {schema})});
      },
      materials: (address: string, options?: Args<Feedback['materials']>[1]) => {
        const {limit, maxChars, ...rest} = options ?? {};
        return client.materials.read({address, ...(options === undefined ? {} : {options: {...rest,
          ...(limit === undefined ? {} : {limit}), ...(maxChars === undefined ? {} : {maxChars})}})});
      },
      describeResource: (address: string) => client.resources.describe({address}),
      resources: (owner: string) => client.resources.list({owner}),
      importResource: (input: Args<Feedback['importResource']>[0]) => client.resources.import(apiContract.feedback.resources.import['~orpc'].inputSchema!.parse({...input, bytes: Array.from(input.bytes)})),
      readResource: async (address: string, options?: Args<Feedback['readResource']>[1]) => {
        const {owner, maxBytes, ...rest} = options ?? {};
        const result = await client.resources.read({address, ...(options === undefined ? {} : {options: {...rest,
          ...(owner === undefined ? {} : {owner}), ...(maxBytes === undefined ? {} : {maxBytes})}})});
        if (!result.ok) return result;
        const value = result.value;
        return value.state === 'external' ? {ok: true as const, value}
          : {ok: true as const, value: {...value, bytes: Uint8Array.from(value.bytes)}};
      },
      attachResource: (owner: string, resource: string) => client.resources.attach({owner, resource}),
      detachResource: (owner: string, resource: string) => client.resources.detach({owner, resource}),
      importing: {
        preview: (input: Args<Feedback['importing']['preview']>[0]) => client.importing.preview(encodeBatch(input)),
        submit: (input: Args<Feedback['importing']['submit']>[0]) => client.importing.submit({...encodeBatch(input), expectedVersion: input.expectedVersion}),
      },
      sharing: {
        preview: (selection: Args<Feedback['sharing']['preview']>[0]) => client.sharing.preview({selection}),
        submit: (input: Args<Feedback['sharing']['submit']>[0]) => client.sharing.submit(input),
      },
      responses: {
        preview: (input: Args<CurrentShareResponses['preview']>[0]) => client.shareResponses.preview(apiContract.feedback.shareResponses.preview['~orpc'].inputSchema!.parse(input)),
        import: (input: Args<CurrentShareResponses['import']>[0]) => client.shareResponses.import(apiContract.feedback.shareResponses.import['~orpc'].inputSchema!.parse(input)),
      },
      decisions: {
        observe: (input: Args<Feedback['decisions']['observe']>[0]) => client.decisions.observe(input),
        read: (address: string) => client.decisions.read({address}),
        compare: (basis: Args<Feedback['decisions']['compare']>[0]) => client.decisions.compare(apiContract.feedback.decisions.compare['~orpc'].inputSchema!.parse({basis})),
        report: (input: Args<Feedback['decisions']['report']>[0]) => client.decisions.report(apiContract.feedback.decisions.report['~orpc'].inputSchema!.parse(input)),
        decide: (input: Args<Feedback['decisions']['decide']>[0]) => client.decisions.decide(apiContract.feedback.decisions.decide['~orpc'].inputSchema!.parse(input)),
      },
    };
  } catch (error) {await connection.close(); throw error;}
}
/** Positional optional arguments become omitted wire keys; supplied values remain intact. */
function queryInput(options: Args<Queries['responses']>[1]) {
  if (options === undefined) return {};
  const {refresh, limit, includeMembers, ...rest} = options;
  return {options: {...rest, ...(refresh === undefined ? {} : {refresh}),
    ...(limit === undefined ? {} : {limit}), ...(includeMembers === undefined ? {} : {includeMembers})}};
}
function encodeBatch(input: Args<Feedback['importing']['preview']>[0]) {
  return {...input, batch: {...input.batch, records: input.batch.records.map(record => ({...record,
    material: record.material.state === 'bytes' ? {...record.material, bytes: Array.from(record.material.bytes)} : record.material}))}};
}
