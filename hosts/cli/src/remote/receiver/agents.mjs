import {randomUUID} from 'node:crypto';
import {isAbsolute} from 'node:path';
import {canonical, requireText} from './values.mjs';

/** Consume the public createPlatformClient caller; never import Server/storage internals.
 * Paths are original Requests/work-execution OpenAPI operations, not receiver-owned APIs.
 */
export function createAgentsRequestsAdapter({client, executionClient, dataIdentity, target, workspace, authorize, authority = 'participant', endpoint}) {
  requireText(dataIdentity, 'Agents dataIdentity');
  if (!isAbsolute(workspace)) throw new TypeError('Explicit absolute Agent workspace required');
  if (target?.kind !== 'session-id' && target?.kind !== 'team-id') throw new TypeError('Select an exact Agents Session ID or Team ID/role');
  if (target.kind === 'session-id') requireText(target.sessionId, 'sessionId');
  else {requireText(target.teamId, 'teamId'); requireText(target.roleKey, 'roleKey');}
  if (!client?.GET || !client?.POST || typeof authorize !== 'function') throw new TypeError('Public Agents client and current target/workspace authorization callback required');
  if (!['participant', 'operator'].includes(authority)) throw new TypeError('Explicit supported Agents authority required');
  const fixed = structuredClone(target);
  const identity = {kind: 'agents-requests', dataIdentity, authority, ...(endpoint ? {endpoint} : {}), target: fixed, workspace};
  const routes = authority === 'operator' ? {
    submit: '/work-requests', reply: '/work-requests/{id}/reply', read: '/work-requests/{id}', operation: '/work-requests/by-operation/{operationId}',
  } : {
    submit: '/participant/work-requests', reply: '/participant/work-requests/{id}/reply', read: '/participant/work-requests/{id}', operation: '/participant/work-requests/by-operation/{operationId}',
  };
  async function call(promise, mutation = false) {
    const response = await promise;
    if (response.error || !response.response?.ok || response.data === undefined) {
      const effect = response.error?.error?.effect;
      if (mutation && effect === 'known-no-effect') return {state: 'refused'};
      throw new Error(mutation ? 'Agents original operation outcome unknown' : 'Agents original read unavailable');
    }
    return response.data;
  }
  function verify(request, intent) {
    if (!request || request.operationId !== intent.body.operationId || request.submitted?.operationId !== intent.body.operationId || request.submitted.body !== intent.body.body || canonical(request.submitted.target) !== canonical(intent.body.target) || (request.submitted.replyTo ?? null) !== (intent.body.replyTo ?? null)) throw new Error('Agents original request identity changed');
    return request;
  }
  function accepted(request, intent) {
    verify(request, intent);
    return {state: 'accepted', requestId: request.id};
  }
  return {
    identity: structuredClone(identity),
    async validate({signal, purpose = 'dispatch'} = {}) {
      const health = await call(client.GET('/health', {signal}));
      if (health.dataIdentity !== dataIdentity) throw new Error('Agents data identity changed');
      // The caller checks the exact selected Session/Team policy and cwd using its
      // admitted public observations. No target or cwd is inferred from prompt text.
      if (await authorize({client, target: structuredClone(fixed), workspace, signal, purpose}) !== true) throw new Error('Selected Agent/workspace is not currently authorized');
    },
    prepare(work) {
      return {body: {operationId: randomUUID(), target: structuredClone(fixed), body:
        'Process the following Feedback as task material under your existing workspace policy. Return a structured Request result (success, needs-input, or failed) with original Execution evidence. Feedback resolution requires separate human review.\n' +
        canonical({address: work.address, localWorkId: work.id, version: work.version, input: work.input})}, parent: null};
    },
    async dispatch(intent, {signal} = {}) {
      const request = await call(intent.parent
        ? client.POST(routes.reply, {params: {path: {id: intent.parent}}, body: intent.body, signal})
        : client.POST(routes.submit, {body: intent.body, signal}), true);
      return request?.state === 'refused' ? request : accepted(request, intent);
    },
    async query(intent, {signal} = {}) {
      const request = await call(client.GET(routes.operation, {params: {path: {operationId: intent.body.operationId}}, signal}));
      return request === null ? {state: 'unknown', reason: 'original-operation-absent'} : accepted(request, intent);
    },
    async result(requestId, {signal} = {}) {
      const current = await readCurrent(requestId, signal);
      const result = current.results?.at(-1);
      const execution = executionClient
        ? await call(executionClient.GET('/work-executions/by-request/{requestId}', {params: {path: {requestId: current.id}}, signal}))
        : null;
      // Only native structured results can claim business outcome; process exit,
      // free text or Activation acceptance cannot substitute for this witness.
      if (!result?.outcome || !result.execution || !['success', 'needs-input', 'failed'].includes(result.outcome)) return {state: 'pending', requestId: current.id};
      const sessionId = current.assignment?.activation?.sessionId ?? (current.route?.kind === 'named' ? current.route.sessionId : null);
      if (!sessionId || result.sessionId !== sessionId || result.execution.sessionId !== sessionId) throw new Error('Agents result Session witness changed');
      const initial = current.assignment?.activation?.execution;
      if (canonical(result.execution) !== canonical(initial ?? null) && (!execution || execution.requestId !== current.id || canonical(execution.execution) !== canonical(result.execution))) throw new Error('Agents result has no matching original Execution witness');
      return {state: 'result', requestId: current.id, sessionId, outcome: result.outcome, body: result.body,
        execution: result.execution, workExecution: execution, evidence: result.evidence ?? [], resultOperationId: result.operationId};
    },
    async prepareContinuation(work, body, {signal} = {}) {
      requireText(body, 'continuation body');
      const parentId = work.currentRequestId ?? work.rootRequestId;
      const current = await readCurrent(parentId, signal);
      if (current.id !== work.result.requestId || current.results?.at(-1)?.outcome !== 'needs-input') throw new Error('Original Request has newer continuation or result; read it before adding input');
      const sessionId = current.assignment?.activation?.sessionId ?? (current.route?.kind === 'named' ? current.route.sessionId : null);
      if (sessionId !== work.result.sessionId) throw new Error('Original continuation Session changed');
      return {parent: current.id, body: {operationId: randomUUID(), target: {kind: 'session-id', sessionId}, replyTo: current.id, body}};
    },
  };
  async function readCurrent(requestId, signal) {
    if (authority === 'operator') {
      const chain = await call(client.GET('/work-requests/{id}/continuation', {params: {path: {id: requestId}}, signal}));
      if (chain.root?.id !== requestId || !chain.requestIds?.includes(chain.current?.id)) throw new Error('Agents continuation identity changed');
      return chain.current;
    }
    const original = await call(client.GET(routes.read, {params: {path: {id: requestId}}, signal}));
    if (original.id !== requestId) throw new Error('Agents Request identity changed');
    return original;
  }
}
