/** @aiPurpose Connect browser-safe domain and portable Clients through the existing common host without owning Providers. */
import {createORPCClient} from '@orpc/client';
import {RPCLink} from '@orpc/client/fetch';
import {createInspectionCaller} from '../inspection/transport/index.js';
import type {InspectionRequestProvider} from '../inspection/transport/index.js';
import {apiContract, type ApiClient, type ApiConnection} from './contract.js';
import {checkedRemoteClient} from './transport.js';
import {managedClient} from './lifecycle.js';
import {boundedJsonFetch} from '../http-transport.js';
import {resolveServiceEndpoint, serviceUrl, type ServiceAddress} from '../service/endpoint.js';
import {discoverFeedbackService, openFeedbackClient} from '../feedback-service/client.js';
import {createContextClient} from '../context/client.js';
import {createRemoteRuntime} from './runtime.js';
import {addressedProject} from '../service/projects.js';
export type {ApiClient, ApiConnection} from './contract.js';
export type RemoteApiOptions = ServiceAddress & {projectId?: string; token?: string; nativeCredential?: string; clientOrigin?: string; spaceId?: string; fetch?: typeof globalThis.fetch; webSocketFactory?: import('../inspection/transport/index.js').DevtoolsWebSocketFactory; credentials?: Request['credentials']; signal?: AbortSignal};
/** @aiPurpose Connect one common callable interface with native project and portable service admission kept explicit. @aiUsage No connection or mutation is retried; projectId is needed only for native project operations. */
export async function openRemoteApiClient(options: RemoteApiOptions): Promise<ApiConnection> {
  const endpoint = resolveServiceEndpoint(options);
  const managedProject = addressedProject(endpoint.url);
  if (managedProject && options.projectId !== undefined && options.projectId !== managedProject) throw new TypeError('Native project differs from the managed project endpoint');
  if (options.projectId !== undefined && !/^[A-Za-z0-9_-]{1,256}$/.test(options.projectId)) throw new TypeError('An exact service origin and valid projectId are required');
  const headers = options.token ? {authorization: 'Bearer ' + options.token} : {};
  const fetcher = options.fetch ?? globalThis.fetch;
  // Cache only completed admission. One caller's cancelled discovery must not
  // become another caller's shared failure or the client's future default signal.
  let portable: Awaited<ReturnType<typeof openFeedbackClient>> | undefined;
  const portableOptions = {endpoint: endpoint.url, headers,
    ...(options.credentials ? {credentials: options.credentials} : {}),
    ...(options.signal ? {signal: options.signal} : {}),
    ...(options.fetch ? {fetch: options.fetch} : {}),
  };
  const getPortable = async (signal?: AbortSignal) => {
    if (portable) return portable;
    const selectedSignal = signal && options.signal ? AbortSignal.any([signal, options.signal]) : signal ?? options.signal;
    const discovery = await discoverFeedbackService({...portableOptions, ...(selectedSignal ? {signal: selectedSignal} : {})});
    const opened = await openFeedbackClient({...portableOptions, serverId: discovery.server.id}, signal ? {signal} : undefined);
    return portable ??= opened;
  };
  async function selectedSpace() {
    const discovery = (await getPortable()).discovery;
    const spaces = discovery.spaces.filter(space => options.spaceId === undefined || space.id === options.spaceId);
    if (spaces.length !== 1) throw new TypeError('Select exactly one admitted Feedback space'); return spaces[0]!.id;
  }
  async function selectedProject() {
    if (options.projectId) return options.projectId;
    const discovery = (await getPortable()).discovery, spaceId = await selectedSpace();
    const bindings = discovery.inspection?.mode === 'authenticated' ? discovery.inspection.spaceBindings.filter(binding => binding.spaceId === spaceId) : [];
    if (bindings.length !== 1) throw new TypeError('Select a native project explicitly'); return bindings[0]!.projectId;
  }
  async function prepareInput(path: readonly string[], input: unknown) {
    if (path[0] !== 'portable' || path[1] !== 'feedback' || path[2] === 'discover' || !input || typeof input !== 'object' || Array.isArray(input)) return input;
    const explicit = Object.hasOwn(input, 'spaceId') ? (input as {spaceId: unknown}).spaceId : undefined;
    if (explicit !== undefined && options.spaceId !== undefined && explicit !== options.spaceId) throw new TypeError('Input spaceId conflicts with configured space');
    const spaceId = explicit ?? await selectedSpace();
    const discovery = (await getPortable()).discovery;
    if (typeof spaceId !== 'string' || !discovery.spaces.some(space => space.id === spaceId)) throw new TypeError('Select an admitted Feedback space');
    return {...input, spaceId};
  }

  const rpc = createORPCClient<ApiClient>(new RPCLink({url: async () => new URL(serviceUrl(endpoint, managedProject ? 'api/contracts' : 'api/contracts/projects/' + encodeURIComponent(await selectedProject()))), headers: options.nativeCredential ? {authorization: 'Bearer ' + options.nativeCredential} : managedProject ? {} : headers,
    fetch: (request, init) => {
      return boundedJsonFetch(fetcher, 64 * 1024 * 1024)(new Request(request, {...init, redirect: 'error', cache: 'no-store', signal: AbortSignal.any([request.signal, AbortSignal.timeout(15000)])}));
    },
  }));
  const portableFeedback = Object.fromEntries(Object.keys(apiContract.portable.feedback).map(name => [name, async (input: unknown = {}, callOptions?: {signal?: AbortSignal}) => {
    const client = await getPortable(callOptions?.signal); return (client as any)[name](await prepareInput(['portable', 'feedback', name], input), callOptions);
  }])) as ApiClient['portable']['feedback'];
  const context = createContextClient(portableOptions);
  let runtime: ReturnType<typeof createRemoteRuntime> | undefined;
  let runtimeOpening: Promise<ReturnType<typeof createRemoteRuntime>> | undefined;
  const getRuntime = () => runtimeOpening ??= (async () => {
    const projectId = options.projectId ?? (options.nativeCredential ? managedProject : undefined);
    runtime = createRemoteRuntime({...options, origin: endpoint.origin, endpoint: endpoint.url, ...(projectId ? {projectId} : {discovery: (await getPortable()).discovery})});
    await runtime.connect(); return runtime;
  })();
  const provider: InspectionRequestProvider = {async request(request) {
    const peer = await getRuntime();
    return peer.request({...request, ...(request.params === undefined ? {} : {params: request.params})} as Parameters<typeof peer.request>[0]);
  }};
  const inspectionCaller = createInspectionCaller(provider, {resultContext: () => {
    const connection = runtime?.connection, auth = connection && 'authentication' in connection ? connection.authentication : undefined;
    return auth ? {projectId: auth.binding.projectId, binding: auth.binding} : {};
  }});
  const inspection = createORPCClient<ApiClient['inspection']>({async call(path, input) {
    // Acquire real authenticated authority before the canonical caller captures result correlation scope.
    await getRuntime();
    if (path.length !== 1 || !Object.hasOwn(apiContract.inspection, path[0]!)) throw new TypeError('Unknown Inspection operation');
    return (inspectionCaller as any)[path[0]!](input);
  }});

  const client: ApiClient = {feedback: checkedRemoteClient(apiContract.feedback, rpc.feedback, selectedProject), context: options.projectId ? checkedRemoteClient(apiContract.context, rpc.context, selectedProject) : {importCapture: async ({capture}) => {
    if (capture.visual?.length) throw new TypeError('Upload Context images first and use portable.context.importCapture with resource references');
    const {visual: _visual, ...withoutImages} = capture;
    return (await context.importCapture({capture: withoutImages})).result;
  }, read: input => context.read(input)},
    inspection, portable: {feedback: portableFeedback, context, runtime: checkedRemoteClient(apiContract.portable.runtime, {listSessions: async () => (await getRuntime()).listSessions()})}};
  return {...managedClient(apiContract, client, async () => {runtime?.dispose();}), prepareInput};
}
