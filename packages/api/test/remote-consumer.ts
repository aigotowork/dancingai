import {openApiClient, type ApiConnectionOptions} from '@dancingai/api/sdk/node';
import {apiContract, type ApiClient, type ApiConnection} from '@dancingai/api/contract';
import {describeContract} from '@dancingai/service-contract';
import {RPC_METHODS, type RuntimeSession} from '@dancingai/inspection-contracts/protocol';

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
type Assert<T extends true> = T;
type SessionsContract = Assert<Equal<Awaited<ReturnType<ApiClient['portable']['runtime']['listSessions']>>, RuntimeSession[]>>;
type Inspection = ApiClient['inspection'];
type StateInput = Parameters<Inspection[typeof RPC_METHODS.getComponentState]>[0];
type InvokeInput = Parameters<Inspection[typeof RPC_METHODS.invokeComponentOperation]>[0];

declare const client: ApiClient;
declare const options: ApiConnectionOptions;
const opened: Promise<ApiConnection> = openApiClient(options);
const path: string = describeContract(apiContract).operations[0]!.path.join('.');
const stateInput: StateInput = {sessionId: 'session', params: {componentId: 'component'}};
client.inspection[RPC_METHODS.getComponentState](stateInput);
client.inspection[RPC_METHODS.getRuntimeInfo]({sessionId: 'session'});
// @ts-expect-error runtime info is a no-params operation
client.inspection[RPC_METHODS.getRuntimeInfo]({sessionId: 'session', params: {}});
// @ts-expect-error canonical state requests require a component ID
client.inspection[RPC_METHODS.getComponentState]({sessionId: 'session', params: {}});
// @ts-expect-error canonical invocation requires a discovery revision and confirmation
const missingInvocation: InvokeInput = {sessionId: 'session', params: {componentId: 'component', operationId: 'operation', args: []}};
void opened; void path; void missingInvocation;
