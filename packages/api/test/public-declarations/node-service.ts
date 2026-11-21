/** Compile emitted public exports with ES2022 + Node types, without DOM ambient declarations. */
import {openRemoteApiClient, type RemoteApiOptions} from '@dancingai/api/sdk';
import {openFeedbackClient, type FeedbackServiceOptions} from '@dancingai/api/feedback';
import {createContextClient} from '@dancingai/api/context';
import {locateInspectionService, readWorkbenchBootstrap, type ServiceRequestOptions, type ServiceLocationDocument, type WorkbenchBootstrapDocument} from '@dancingai/api/service';

// Compile-only: this function is never invoked and acquires no connection.
function consumeNodeService() {
  const endpoint = 'https://service.example/team/inspection/';
  const transport: ServiceRequestOptions = {headers: new Headers({authorization: 'Bearer fixture'}),
    credentials: new Request(endpoint).credentials, fetch: globalThis.fetch, signal: new AbortController().signal};
  const recordHeaders: ServiceRequestOptions = {headers: {'x-fixture': 'node'}, credentials: 'omit'};
  const tupleHeaders: ServiceRequestOptions = {headers: [['x-fixture', 'node']], credentials: 'include'};
  const remote: RemoteApiOptions = {endpoint, credentials: 'same-origin', fetch: globalThis.fetch};
  const feedback: FeedbackServiceOptions = {...transport, endpoint, serverId: 'fixture'};
  const bootstrapDocument: WorkbenchBootstrapDocument = {getElementById: () => null};
  const locationDocument: ServiceLocationDocument = {baseURI: endpoint, querySelectorAll: () => []};
  const bootstrap = readWorkbenchBootstrap(bootstrapDocument);
  const location = locateInspectionService({...transport, document: locationDocument});
  const context = createContextClient({...transport, endpoint});
  void openRemoteApiClient(remote);
  void openFeedbackClient(feedback, {signal: new AbortController().signal});
  void [bootstrap, location, context, recordHeaders, tupleHeaders];

  // @ts-expect-error credentials retain the native Fetch literal choices
  const invalidCredentials: ServiceRequestOptions = {credentials: 'inherit'};
  // @ts-expect-error the SDK retains the same native Fetch choices
  const invalidRemote: RemoteApiOptions = {endpoint, credentials: 'inherit'};
  // @ts-expect-error header values must be strings
  const invalidHeaders: ServiceRequestOptions = {headers: {authorization: 42}};
  void [invalidCredentials, invalidRemote, invalidHeaders];
}
void consumeNodeService;
