/** @aiPurpose Compose connection-owned Node Providers or select the same remote Client from explicit configuration. */
import WebSocket from 'ws';
import {RPC_METHODS, type RuntimeSession} from '@dancingai/inspection-contracts/protocol';
import {createRouterClient, ORPCError} from '@orpc/server';
import {createFeedback, type FeedbackInput} from '@dancingai/feedback/node';
import {bindFeedbackContract} from '@dancingai/feedback/provider';
import {createContextService, createContextCaller} from '@dancingai/inspection-contracts/context';
import {createInspectionCaller, type InspectionRequestProvider, type InspectionCallerOptions} from '../inspection/transport/index.js';
import {apiContract, type ApiClient, type ApiConnection} from './contract.js';
import {openRemoteApiClient, type RemoteApiOptions} from './client.js';
import {bindClientContract} from './router.js';
import {contextHttpContract} from '../context/contract.js';
import {managedClient} from './lifecycle.js';
import {createFeedbackServiceProvider, type FeedbackActor} from '../feedback-service/provider.js';
export type {ApiClient, ApiConnection, RemoteApiOptions};
export type ApiInspectionProvider = InspectionRequestProvider & {listSessions?(): Promise<RuntimeSession[]>};
export type InProcessApiOptions = {mode: 'in-process'; feedback: FeedbackInput; contextDirectory?: string; inspection?: ApiInspectionProvider; inspectionContext?: NonNullable<InspectionCallerOptions['resultContext']>;
  portable?: {server: {id: string; name: string}; space: {id: string; name: string; directory: string; contextDirectory?: string; existingRecords?: {access: 'read-write'}}; actor: FeedbackActor}};
export type ApiConnectionOptions = ({mode: 'remote'} & RemoteApiOptions) | InProcessApiOptions;
/** @aiPurpose Choose local Providers or network access while preserving one callable contract. @aiUsage JSON config may configure files/SQLite and portable actor/space; live Inspection requires an explicitly injected request Provider. */
export async function openApiClient(options: ApiConnectionOptions): Promise<ApiConnection> {
  if (!options || !['remote', 'in-process'].includes(options.mode)) throw new TypeError('Select remote or in-process API mode');
  if (options.mode === 'remote') return openRemoteApiClient({...options, webSocketFactory: options.webSocketFactory ?? ((url: string) => new WebSocket(url, options.clientOrigin ? {origin: options.clientOrigin} : {}) as unknown as ReturnType<NonNullable<RemoteApiOptions['webSocketFactory']>>)});
  if (!options.feedback || typeof options.feedback.cwd !== 'string' || !options.feedback.storage || !['files', 'sqlite'].includes(options.feedback.storage.kind)) throw new TypeError('In-process mode requires explicit Feedback workspace and storage');
  if (options.portable && (!options.portable.actor?.id || !options.portable.server?.id || !options.portable.space?.id || !options.portable.space.directory)) throw new TypeError('Portable mode requires explicit server, actor and space');
  const owner = await createFeedback(options.feedback);
  let context: ReturnType<typeof createContextService> | undefined, portable: ReturnType<typeof createFeedbackServiceProvider> | undefined;
  try {
    context = createContextService({resources: owner, directory: options.contextDirectory ?? options.portable?.space.contextDirectory ?? 'contexts'});
    const caller = createContextCaller(context);
    if (options.portable) portable = createFeedbackServiceProvider({server: options.portable.server, spaces: [{...options.portable.space, feedback: owner}]});
    const portableClient = portable?.client(async () => options.portable!.actor);
    const missing = () => {throw new ORPCError('NOT_IMPLEMENTED', {message: 'Configure the required Provider explicitly'});};
    const portableFeedback = portableClient ?? Object.fromEntries(Object.keys(apiContract.portable.feedback).map(key => [key, async () => missing()])) as unknown as ApiClient['portable']['feedback'];
    const contextProjection: ApiClient['portable']['context'] = {readImage: async input => {const read = await caller.read({resourceAddress: input.resourceAddress, lane: 'visual'}); if (read.state !== 'available' || read.lane !== 'visual' || !Array.isArray(read.value) || !read.value[input.index]) throw new Error('Original Context image unavailable'); const image = read.value[input.index]!; return {...input, mediaType: image.mediaType, bytesBase64: image.base64};}, importCapture: async input => ({result: await context!.importReferencedCapture(input)}), read: input => caller.read(input)};
    const portableContext = createRouterClient(bindClientContract(contextHttpContract, async () => contextProjection)) as ApiClient['portable']['context'];
    const inspection = createInspectionCaller(options.inspection ?? {request: async () => missing()}, options.inspectionContext ? {resultContext: options.inspectionContext} : {});
    const runtimeProjection: ApiClient['portable']['runtime'] = {listSessions: async () => options.inspection?.listSessions ? options.inspection.listSessions() : (await inspection[RPC_METHODS.serverListSessions]({})).sessions};
    const portableRuntime = createRouterClient(bindClientContract(apiContract.portable.runtime, async () => runtimeProjection)) as ApiClient['portable']['runtime'];
    const client: ApiClient = {feedback: createRouterClient(bindFeedbackContract({feedback: owner})), context: caller,
      inspection,
      portable: {feedback: portableFeedback, context: portableContext, runtime: portableRuntime}};
    const connection = managedClient(apiContract, client, async () => {
      portable?.stopAdmission(); await portable?.whenDrained(); await portable?.dispose();
      context!.stopAdmission(); await context!.whenDrained(); await owner.close();
    });
    return {...connection, async prepareInput(path: readonly string[], input: unknown) {
      if (options.portable && path[0] === 'portable' && path[1] === 'feedback' && path[2] !== 'discover' && input && typeof input === 'object' && 'spaceId' in input && input.spaceId !== options.portable.space.id) throw new TypeError('Input spaceId conflicts with configured space');
      if (options.portable && path[0] === 'portable' && path[1] === 'feedback' && path[2] !== 'discover' && input && typeof input === 'object' && !Array.isArray(input) && !Object.hasOwn(input, 'spaceId')) return {...input, spaceId: options.portable.space.id};
      return input;
    }};
  } catch (error) {portable?.stopAdmission(); await portable?.whenDrained(); context?.stopAdmission(); await context?.whenDrained(); await owner.close(); throw error;}
}

export {createProjectContractBinding, type ProjectContractOptions} from './host.js';
