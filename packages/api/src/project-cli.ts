#!/usr/bin/env node
/** @aiPurpose Run the portable project contract and expose the same remote Feedback SDK from one Node ESM file. */
import {runContractCli} from '@dancingai/cli';
import {connectionOptions} from '@dancingai/cli/connection';
import {describeContract, projectCLI} from '@dancingai/service-contract';
import {createContextClient} from './context/client.js';
import {contextHttpContract} from './context/contract.js';
import {openFeedbackClient, projectFeedbackContract, type FeedbackCallOptions, type FeedbackClient} from './feedback-service/client.js';
import {discloseProject, projectResult} from './feedback-service/project-wire.js';
import type {ServiceRequestOptions} from './service/connection.js';
import {resolveServiceEndpoint} from './service/endpoint.js';

export {collectSourceBuild, publishSourceBuild} from './feedback-service/source-build-publication.js';

export type ProjectClientOptions = ServiceRequestOptions & {
  endpoint?: string; origin?: string; projectId?: string; token?: string; tokenEnv?: string;
  connectionConfig?: string; env?: NodeJS.ProcessEnv; serverId?: string; expectedActorId?: string;
};
type ConnectionValues = Record<string, string | boolean | undefined>;

async function openProject(values: ConnectionValues, env: NodeJS.ProcessEnv, options: ServiceRequestOptions & {
  token?: string; serverId?: string; expectedActorId?: string;
} = {}) {
  const requested = values.connection ?? env.DANCINGAI_CONNECTION;
  if (requested !== undefined && requested !== 'remote') throw new TypeError('Select a remote project endpoint');
  const config = await connectionOptions({...values, connection: 'remote'}, env);
  const {endpoint, origin, projectId} = config;
  if (endpoint !== undefined && typeof endpoint !== 'string' || origin !== undefined && typeof origin !== 'string' ||
      projectId !== undefined && typeof projectId !== 'string') throw new TypeError('Invalid project connection configuration');
  const selected = resolveServiceEndpoint({...(endpoint === undefined ? {} : {endpoint}), ...(origin === undefined ? {} : {origin})});
  const {token: explicitToken, serverId, expectedActorId, ...transport} = options;
  const token = explicitToken ?? config.token;
  if (token !== undefined && typeof token !== 'string') throw new TypeError('Project token must be a string');
  const headers = new Headers(transport.headers);
  if (token !== undefined && (explicitToken !== undefined || !headers.has('authorization'))) headers.set('authorization', 'Bearer ' + token);
  const request = {...transport, endpoint: selected.url, headers};
  const feedback = await openFeedbackClient({...request, ...(projectId === undefined ? {} : {projectId}),
    ...(serverId === undefined ? {} : {serverId}), ...(expectedActorId === undefined ? {} : {expectedActorId})});
  const project = feedback.discovery.project;
  if (!project) throw new TypeError('The endpoint did not disclose a portable project');
  return {feedback, project, request};
}

/** Open the official FeedbackClient using explicit options, DANCINGAI_* env, or an @FILE connection config. */
export async function openProjectClient({endpoint, origin, projectId, tokenEnv, connectionConfig, env = process.env,
  ...options}: ProjectClientOptions = {}): Promise<FeedbackClient> {
  return (await openProject({endpoint, origin, project: projectId, 'token-env': tokenEnv, 'connection-config': connectionConfig}, env, options)).feedback;
}

const contract = {portable: {feedback: projectFeedbackContract, context: contextHttpContract}};
async function runProjectCli(argv: string[], signal: AbortSignal) {
  const commands = projectCLI(describeContract(contract));
  return runContractCli(argv, {commands, executable: 'node dancingai-v5.mjs', profile: 'project', signal,
    async openConnection(values, env) {
      const {feedback, project, request} = await openProject(values, env, {signal}).catch(error => {
        if (error?.status === 401 && !env.DANCINGAI_TOKEN && !values['token-env'] && !values['connection-config'] && !env.DANCINGAI_CONNECTION_CONFIG && !env.FEEDBACK_TOKEN)
          throw Object.assign(new Error('No project credential supplied. Inject DANCINGAI_TOKEN in the private environment of this CLI process. The webpage script can be installed without it.'), {code:'missing-project-token',status:401});
        throw error;
      });
      const discovery = feedback.discovery;
      const projectFeedback = Object.fromEntries(Object.entries(projectFeedbackContract).map(([name, operation]) => {
        const {route, inputSchema} = operation['~orpc'];
        const method = route.path!.split('/').at(-1)!;
        return [name, async (input: unknown, callOptions?: FeedbackCallOptions) => {
          const original = inputSchema!.parse(input);
          if (name === 'discover') return discloseProject(discovery, project.id, project.capabilities.read);
          const call = feedback[name as keyof FeedbackClient] as (input: unknown, options?: FeedbackCallOptions) => Promise<unknown>;
          return projectResult(await call(original, callOptions), project.id, discovery.server.id, true, method);
        }];
      }));
      const context = createContextClient({...request, expectedActorId: discovery.actor.id});
      return {client: {portable: {feedback: projectFeedback, context}}, close: async () => {}};
    }});
}

if (import.meta.main) {
  const stopping = new AbortController();
  const interrupt = () => stopping.abort();
  process.once('SIGINT', interrupt);
  process.once('SIGTERM', interrupt);
  try {
    process.exitCode = await runProjectCli(process.argv.slice(2), stopping.signal);
  } catch (error) {
    const details = error as {code?: string; completed?: unknown; originalRequest?: unknown} | undefined;
    process.stderr.write(JSON.stringify({error: error instanceof Error ? error.message : String(error), code: details?.code ?? 'CLI_ERROR',
      ...(details?.completed === undefined ? {} : {completed: details.completed}),
      ...(details?.originalRequest === undefined ? {} : {state: 'unknown', originalRequest: details.originalRequest})}) + '\n');
    process.exitCode = stopping.signal.aborted ? 130 : details?.code === 'EPIPE' ? 141 : 1;
  } finally {
    process.removeListener('SIGINT', interrupt);
    process.removeListener('SIGTERM', interrupt);
  }
}
