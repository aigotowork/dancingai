/** Contract-derived calls over the original request port; no listener, ownership transfer or replay. */
import {createORPCClient, ORPCError} from '@orpc/client';
import {implement, createRouterClient, type AnyProcedure} from '@orpc/server';
import type {AnyContractProcedure} from '@orpc/contract';
import type {z} from 'zod';
import {
  inspectionContract, isInspectionContractMethod, correlateInspectionResult, isJsonValue,
  isRpcDataValue, isRpcErrorCode, type InspectionClient, type InspectionResultContext, type RpcContractMethod,
  type RpcMethodParams, type InspectionEvent, inspectionEventSchema,
} from '@dancingai/inspection-contracts/protocol';
import type {DevtoolsTransport, DevtoolsTransportUnsubscribe} from '../contracts.js';

export interface InspectionRequestProvider {
  request<M extends RpcContractMethod>(request: {readonly method: M; readonly params?: RpcMethodParams<M>; readonly sessionId?: string}): Promise<unknown>;
}
export interface InspectionCallerOptions {
  /** Trusted host-selected project/binding/asset authority, captured before dispatch; never response data. */
  resultContext?: (request: {method: RpcContractMethod; params?: unknown; sessionId?: string}) => InspectionResultContext;
}
function original(method: RpcContractMethod, input: {params?: unknown; sessionId?: string}) {
  return {method, ...(input.params === undefined ? {} : {params: input.params}), ...(input.sessionId === undefined ? {} : {sessionId: input.sessionId})};
}
function outcomeUnknown(method: RpcContractMethod, input: {params?: unknown; sessionId?: string}, cause?: unknown) {
  return new ORPCError('OUTCOME_UNKNOWN', {message: 'Inspection mutation outcome is unknown; inspect the original request before retrying.', data: {originalRequest: method === 'server.authenticate' ? {method} : original(method, input)}, cause});
}
function code(error: unknown): string | undefined {
  return error !== null && typeof error === 'object' && 'code' in error && typeof error.code === 'string' ? error.code : undefined;
}
/** Explicit protocol refusals establish non-execution. Transport interruption establishes no such fact. */
function isKnownRefusal(error: unknown): boolean {
  const value = code(error);
  return isRpcErrorCode(value) && !['REQUEST_TIMEOUT', 'CONNECTION_CLOSED', 'INTERNAL_ERROR', 'TRANSPORT_ERROR', 'OUTCOME_UNKNOWN', 'SERVICE_UNAVAILABLE'].includes(value);
}
async function execute(provider: InspectionRequestProvider, options: InspectionCallerOptions, method: RpcContractMethod, input: unknown): Promise<unknown> {
  if (!isRpcDataValue(input)) throw new ORPCError('INVALID_PARAMS', {message: 'Inspection input must contain bounded JSON values.'});
  const procedure = inspectionContract[method];
  const schema = procedure['~orpc'].inputSchema as z.ZodType;
  const checked = schema.safeParse(input);
  if (!checked.success) throw new ORPCError('INVALID_PARAMS', {message: 'Invalid Inspection operation input.'});
  const admitted = checked.data as {params?: unknown; sessionId?: string};
  const request = original(method, admitted);
  // Capture trusted authority before crossing the provider boundary; requested session is never result-derived.
  const context = structuredClone(options.resultContext?.(request) ?? {});
  if (admitted.sessionId !== undefined) context.sessionId = admitted.sessionId;
  const writes = procedure['~orpc'].meta.effect === 'write';
  let result: unknown;
  try {result = await provider.request(request as Parameters<InspectionRequestProvider['request']>[0]);}
  catch (error) {
    if (writes && !isKnownRefusal(error)) throw outcomeUnknown(method, admitted, error);
    throw error;
  }
  if (!isJsonValue(result)) {
    if (writes) throw outcomeUnknown(method, admitted);
    throw new ORPCError('INVALID_MESSAGE', {message: 'Inspection returned invalid bounded JSON.'});
  }
  const output = (procedure['~orpc'].outputSchema as z.ZodType).safeParse(result);
  if (!output.success || !correlateInspectionResult(procedure, result, admitted.params, context)) {
    if (writes) throw outcomeUnknown(method, admitted);
    throw new ORPCError('INVALID_MESSAGE', {message: 'Inspection result differs from its request or trusted scope.'});
  }
  return output.data;
}

/** Official oRPC ClientLink borrows the existing authenticated WS request/correlation path. */
export function createInspectionClient(transport: DevtoolsTransport, options: InspectionCallerOptions = {}): InspectionClient {
  const callerOptions: InspectionCallerOptions = {
    resultContext(request) {
      const supplied = options.resultContext?.(request) ?? {};
      const authority = transport.getConnectionSnapshot().authentication;
      return authority ? {...supplied, projectId: authority.binding.projectId, binding: authority.binding} : supplied;
    },
  };
  return createORPCClient<InspectionClient>({
    async call(path, input) {
      if (path.length !== 1 || !isInspectionContractMethod(path[0])) throw new ORPCError('METHOD_NOT_FOUND');
      return execute(transport, callerOptions, path[0], input);
    },
  });
}

/** Official same-process caller binds exactly the declared methods to an admitted host request provider. */
export function createInspectionCaller(provider: InspectionRequestProvider, options: InspectionCallerOptions = {}): InspectionClient {
  const router: Record<string, AnyProcedure> = {};
  for (const [method, procedure] of Object.entries(inspectionContract)) {
    router[method] = implement(procedure as AnyContractProcedure).handler(({input}) => execute(provider, options, method as RpcContractMethod, input));
  }
  const caller = createRouterClient(router);
  return createORPCClient<InspectionClient>({
    async call(path, input) {
      if (path.length !== 1 || !isInspectionContractMethod(path[0])) throw new ORPCError('METHOD_NOT_FOUND');
      if (!isRpcDataValue(input)) throw new ORPCError('INVALID_PARAMS', {message: 'Inspection requires plain bounded JSON data.'});
      try {return await caller[path[0]]!(input);}
      catch (error) {
        if (code(error) === 'BAD_REQUEST') throw new ORPCError('INVALID_PARAMS', {message: 'Invalid Inspection operation input.', cause: error});
        throw error;
      }
    },
  });
}
/** Borrow event subscription lifetime; unknown event names are outside the typed event contract. */
export function subscribeInspectionEvents(transport: DevtoolsTransport, listener: (event: InspectionEvent) => void): DevtoolsTransportUnsubscribe {
  return transport.subscribeEvents(event => {
    const checked = inspectionEventSchema.safeParse(event);
    if (checked.success) listener(checked.data);
  });
}
