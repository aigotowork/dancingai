import {resolve} from 'node:path';
import {createAgentsRequestsAdapter} from './agents.mjs';
import {createFeedbackSource} from './feedback-source.mjs';
import {requireText} from './values.mjs';

/** This is host configuration, not a replacement for either service's DTOs. */
export function configuredReceiverOptions(input, env) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('Receiver configuration must be an object');
  const {agent, ...config} = input;
  if (!agent || agent.kind !== 'agents-requests') throw new TypeError('Select agent.kind=agents-requests explicitly');
  for (const key of Object.keys(agent)) if (!['kind', 'endpoint', 'dataIdentity', 'access', 'timeoutMs'].includes(key)) throw new TypeError('Unknown Agents connection field: ' + key);
  requireText(agent.endpoint, 'Agents endpoint'); requireText(agent.dataIdentity, 'Agents dataIdentity');
  const url = new URL(agent.endpoint);
  if (url.origin !== agent.endpoint || url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) throw new TypeError('Agents endpoint must be an exact loopback HTTP origin');
  const access = agent.access;
  if (!access || !['operator-local', 'operator-token'].includes(access.mode)) throw new TypeError('Select explicit Agents operator-local or operator-token access');
  for (const key of Object.keys(access)) if (!['mode', 'tokenEnv'].includes(key)) throw new TypeError('Unknown Agents access field: ' + key);
  let token;
  if (access.mode === 'operator-token') {
    if (typeof access.tokenEnv !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(access.tokenEnv)) throw new TypeError('Select the Agents operator token environment variable');
    token = env?.[access.tokenEnv];
    if (typeof token !== 'string' || !token || /\s/.test(token)) throw new TypeError('Selected Agents token environment variable is missing or invalid');
  } else if (access.tokenEnv !== undefined) throw new TypeError('operator-local cannot select a token');
  const timeoutMs = agent.timeoutMs ?? 5000;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60000) throw new TypeError('Agents timeoutMs must be in 1..60000');
  if (config.target?.kind !== 'team-id') {
    const error = new TypeError('Configured receiver requires an exact team-id/roleKey; public session observations do not establish its original workspace. Use a Team target or a separately authorized adapter.');
    error.code = 'AGENTS_SESSION_WORKSPACE_UNAVAILABLE'; throw error;
  }
  return {config, connection: {endpoint: agent.endpoint, dataIdentity: agent.dataIdentity, accessMode: access.mode, timeoutMs}, token};
}

/** Bounded once-only transport passed to the original public generated Client.
 * This adds cancellation/size/redirect policy, not request routing or retries.
 */
function agentsFetch(connection, signal, fetcher) {
  return async (input, init) => {
    signal.throwIfAborted();
    const request = new Request(input, init);
    if (new URL(request.url).origin !== connection.endpoint) throw new Error('Agents request endpoint changed');
    const response = await fetcher(new Request(request, {redirect: 'error', cache: 'no-store', signal: AbortSignal.any([signal, request.signal, AbortSignal.timeout(connection.timeoutMs)])}));
    const chunks = [], reader = response.body?.getReader(); let length = 0;
    if (reader) {
      try {
        for (;;) {
          const chunk = await reader.read(); if (chunk.done) break;
          length += chunk.value.byteLength;
          if (length > 4 * 1024 * 1024) {await reader.cancel(); throw new Error('Agents response exceeds receiver bound');}
          chunks.push(chunk.value);
        }
      } finally {reader.releaseLock();}
    }
    return new Response([204, 205, 304].includes(response.status) ? null : Buffer.concat(chunks), {status: response.status, statusText: response.statusText, headers: response.headers});
  };
}

/** Compose the ordinary CLI's explicit config using actual public Clients.
 * Factory injection is intentionally unnecessary on the executable path.
 * `client` is borrowed; close drains receiver work and releases its own resources.
 */
export async function openConfiguredFeedbackReceiver({client, config: input, signal, env = process.env, fetch: fetcher = globalThis.fetch}) {
  const {config: selected, connection, token} = configuredReceiverOptions(input, env);
  const {openFeedbackReceiver, validateReceiverConfig} = await import('./index.mjs');
  const {parseServiceEndpoint} = await import('@dancingai/api/service');
  const config = validateReceiverConfig({...selected, endpoint: parseServiceEndpoint(selected.endpoint).url});
  const controller = new AbortController();
  const activeSignal = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
  activeSignal.throwIfAborted();
  let createPlatformClient;
  try {({createPlatformClient} = await import('@dancingai/agents-platform/client'));}
  catch {
    const error = new Error('Public Agents Client export @dancingai/agents-platform/client is unavailable; prepare the selected public dependency before receiving.');
    error.code = 'AGENTS_PUBLIC_CLIENT_UNAVAILABLE'; throw error;
  }
  const agents = createPlatformClient(connection.endpoint, agentsFetch(connection, activeSignal, fetcher), {dataIdentity: connection.dataIdentity, ...(token ? {accessToken: token} : {})});
  async function authorize({target, workspace, signal: operationSignal, purpose}) {
    const actor = await agents.GET('/actor', {signal: operationSignal});
    const context = actor.data?.context;
    if (!actor.response?.ok || context?.dataIdentity !== connection.dataIdentity || context.actor?.kind !== 'operator' || context.actor.id !== 'bigboss' || context.authentication?.kind !== 'operator' || context.authentication.access !== connection.accessMode.slice('operator-'.length)) throw new Error('Selected Agents operator identity/access changed');
    // Original effect reads retain their own authority when a Team's current
    // launch policy changes. Only a new dispatch needs current role readiness.
    if (purpose === 'read') return true;
    const observation = await agents.GET('/teams/{id}/roles/{roleKey}/work-execution-configuration', {params: {path: {id: target.teamId, roleKey: target.roleKey}}, signal: operationSignal});
    const current = observation.data;
    if (!observation.response?.ok || current?.teamId !== target.teamId || current.roleKey !== target.roleKey || current.ready !== true || typeof current.cwd !== 'string' || resolve(current.cwd) !== resolve(workspace)) throw new Error('Selected Agents Team role is unavailable or its workspace changed');
    return true;
  }
  const agent = createAgentsRequestsAdapter({client: agents, executionClient: agents, dataIdentity: connection.dataIdentity, endpoint: connection.endpoint, authority: 'operator', target: config.target, workspace: config.workspace, authorize});
  const source = createFeedbackSource({client, config});
  try {
    const receiver = await openFeedbackReceiver({config, source, agent, signal: activeSignal});
    const close = () => {controller.abort(); return receiver.close();};
    return {...receiver, close};
  } catch (error) {controller.abort(); throw error;}
}
