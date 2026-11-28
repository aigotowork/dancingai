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
import {addressedProject} from './service/projects.js';

export {collectSourceBuild, publishSourceBuild} from './feedback-service/source-build-publication.js';

export type ProjectClientOptions = ServiceRequestOptions & {
  endpoint?: string; origin?: string; projectId?: string; token?: string; tokenEnv?: string;
  connectionConfig?: string; env?: NodeJS.ProcessEnv; serverId?: string; expectedActorId?: string;
};
type ConnectionValues = Record<string, string | boolean | undefined>;

async function openProject(values: ConnectionValues, env: NodeJS.ProcessEnv, options: ServiceRequestOptions & {
  token?: string; serverId?: string; expectedActorId?: string;
} = {}, cli = false) {
  const configPath = values['connection-config'] ?? env.DANCINGAI_CONNECTION_CONFIG;
  const requested = values.connection ?? (configPath === undefined ? env.DANCINGAI_CONNECTION : undefined);
  if (requested !== undefined && requested !== 'remote') throw new TypeError('Select a remote project endpoint');
  if (configPath !== undefined && (values.endpoint !== undefined || values.origin !== undefined))
    throw new TypeError('Choose --connection-config or an explicit endpoint, not both');
  // Do not send the selected project's credential to an inherited shell address.
  const connectionEnv = configPath === undefined ? env : {...env, DANCINGAI_ENDPOINT: undefined, DANCINGAI_ORIGIN: undefined, DANCINGAI_PROJECT: undefined};
  const config = await connectionOptions({...values, 'connection-config': configPath, connection: 'remote'}, connectionEnv);
  const {endpoint, origin, projectId, expectedRole} = config;
  if (endpoint !== undefined && typeof endpoint !== 'string' || origin !== undefined && typeof origin !== 'string' ||
      projectId !== undefined && typeof projectId !== 'string') throw new TypeError('Invalid project connection configuration');
  const selected = resolveServiceEndpoint({...(endpoint === undefined ? {} : {endpoint}), ...(origin === undefined ? {} : {origin})});
  const addressed = addressedProject(selected.url);
  if (projectId !== undefined && addressed !== undefined && projectId !== addressed)
    throw Object.assign(new Error('The selected URL does not match projectId. Copy the project URL and ID from Workbench.'), {code:'project-identity-changed'});
  if (expectedRole !== undefined && expectedRole !== 'submit' && expectedRole !== 'manage')
    throw new TypeError('expectedRole must be submit or manage');
  const {token: explicitToken, serverId, expectedActorId, ...transport} = options;
  const token = explicitToken ?? config.token;
  if (token !== undefined && typeof token !== 'string') throw new TypeError('Project token must be a string');
  const headers = new Headers(transport.headers);
  if (token !== undefined && (explicitToken !== undefined || !headers.has('authorization'))) {
    if (token.trim()) headers.set('authorization', 'Bearer ' + token);
    else headers.delete('authorization');
  }
  const request = {...transport, endpoint: selected.url, headers};
  const feedback = await openFeedbackClient({...request, ...(projectId === undefined ? {} : {projectId}),
    ...(serverId === undefined ? {} : {serverId}), ...(expectedActorId === undefined ? {} : {expectedActorId})}).catch(error => {
    if (cli && error?.status === 401) {
      if (!headers.get('authorization')?.trim())
        throw Object.assign(new Error('No project credential supplied. Inject DANCINGAI_TOKEN in the private environment of this CLI process. The webpage script can be installed without it.'), {code:'missing-project-token',status:401});
      throw Object.assign(new Error(error.message + '. Check the project URL and its credential.'), {code:error.code,status:401});
    }
    if (cli && error?.code === 'project-identity-changed')
      throw Object.assign(new Error('Discovery did not match the selected project. Copy the project URL and ID from Workbench.'), {code:error.code,status:error.status});
    throw error;
  });
  const project = feedback.discovery.project;
  if (!project) throw new TypeError('The endpoint did not disclose a portable project');
  const {read, create} = project.capabilities;
  if (expectedRole === 'manage' && !read || expectedRole === 'submit' && (!create || read))
    throw Object.assign(new Error('Discovery does not match expectedRole ' + expectedRole + '. Supply that project credential.'), {code:'project-role-mismatch'});
  return {feedback, project, request};
}

/** Open the official FeedbackClient using explicit options, DANCINGAI_* env, or a FILE / @FILE connection config. */
export async function openProjectClient({endpoint, origin, projectId, tokenEnv, connectionConfig, env = process.env,
  ...options}: ProjectClientOptions = {}): Promise<FeedbackClient> {
  return (await openProject({endpoint, origin, project: projectId, 'token-env': tokenEnv, 'connection-config': connectionConfig}, env, options)).feedback;
}

const contract = {portable: {feedback: projectFeedbackContract, context: contextHttpContract}};
async function runProjectCli(argv: string[], signal: AbortSignal) {
  const commands = projectCLI(describeContract(contract)).map(command => {
    if (command.path.at(-1) !== 'createFeedback') return command;
    const inputSchema = {...command.inputSchema, required: (command.inputSchema.required ?? []).filter(field => field !== 'contextRefs')};
    return {...command, inputSchema, help: 'Omitted --context-refs defaults to []. Keep the original --request-id for feedback request.'};
  });
  return runContractCli(argv, {commands, executable: 'dancingai', profile: 'project', signal,
    async openConnection(values, env) {
      const {feedback, project, request} = await openProject(values, env, {signal}, true);
      const discovery = feedback.discovery;
      const projectFeedback = Object.fromEntries(Object.entries(projectFeedbackContract).map(([name, operation]) => {
        const {route, inputSchema} = operation['~orpc'];
        const method = route.path!.split('/').at(-1)!;
        return [name, async (input: unknown, callOptions?: FeedbackCallOptions) => {
          const original = inputSchema!.parse(name === 'createFeedback' && input && typeof input === 'object' && !Object.hasOwn(input, 'contextRefs')
            ? {...input, contextRefs: []} : input);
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
