/** @aiPurpose Mount native project contracts on the borrowed common listener with original per-operation authority. */
import type {IncomingMessage} from 'node:http';
import {BodyLimitPlugin, RPCHandler} from '@orpc/server/node';
import {ORPCError} from '@orpc/server';
import {feedbackContract} from '@dancingai/feedback/contract';
import {bindFeedbackContract} from '@dancingai/feedback/provider';
import type {Feedback} from '@dancingai/feedback/node';
import {contextContract, createContextService, createContextCaller, type ContextResources, type ContextUploadAccess} from '@dancingai/inspection-contracts/context';
import {bindClientContract} from './router.js';
import {normalizeServiceBasePath} from '../service/endpoint.js';
import type {HostBinding} from '../host.js';
export type ProjectContractOptions = {basePath?: string; projectId?: string; projects: readonly {projectId: string; feedback: Feedback; contextDirectory?: string}[];
  authorize(request: IncomingMessage, projectId: string, effect: 'read' | 'write', operation?: string): Promise<void>;
  contextResources?(request: IncomingMessage, projectId: string, effect: 'read' | 'write'): Promise<ContextResources>;
  contextUploads?(request: IncomingMessage, projectId: string): Promise<ContextUploadAccess | undefined>;
  allowsOrigin?(origin: string, projectId: string): Promise<boolean>};
/** @aiPurpose Reuse domain Providers for native RPC without another listener or repository. @aiUsage Caller authenticates each operation and each native creation/decision boundary; dispose before closing borrowed owners. */
export function createProjectContractBinding(options: ProjectContractOptions): HostBinding {
  const prefix = normalizeServiceBasePath(options.basePath ?? '/') + (options.projectId ? 'api/contracts/' : 'api/contracts/projects/'), pending = new Set<Promise<unknown>>(); let stopped = false;
  const contexts: ReturnType<typeof createContextService>[] = [];
  const handlers = new Map(options.projects.map(project => {
    const context = createContextService({resources: project.feedback, directory: project.contextDirectory ?? 'contexts'}); contexts.push(context);
    const admit = async (request: IncomingMessage, effect: 'read' | 'write', operation?: string) => {
      try {await options.authorize(request, project.projectId, effect, operation);}
      catch (error) {
        if (error instanceof ORPCError) throw error;
        const code = error !== null && typeof error === 'object' && 'code' in error ? error.code : undefined;
        const status = error !== null && typeof error === 'object' && 'status' in error ? error.status : undefined;
        if (status === 401 || code === 'unauthenticated' || code === 'expired') throw new ORPCError('UNAUTHORIZED', {cause: error});
        if (status === 403 || code === 'forbidden') throw new ORPCError('FORBIDDEN', {cause: error});
        // Unknown authorization failures happen before this operation dispatches.
        throw new ORPCError('FORBIDDEN', {message: 'Project operation was not admitted', cause: error});
      }
    };
    const feedback = bindFeedbackContract<{request: IncomingMessage}>({feedback: project.feedback,
      authorize: async ({operation, context}) => {
        let procedure: any = feedbackContract; for (const part of operation.split('.')) procedure = procedure[part];
        await admit(context.request, procedure['~orpc'].meta.effect === 'write' ? 'write' : 'read', operation);
      }, creationAdmission: (context) => admit(context.request, 'write'),
      decisionAdmission: (context, operation) => admit(context.request, operation.kind === 'create' || operation.kind === 'setStatus' ? 'write' : 'read'),
      discussionAdmission: async (context) => {await admit(context.request, 'read'); return true;},
    });
    const contextClient = createContextCaller(context);
    const contextRouter = bindClientContract<typeof contextContract, {request: IncomingMessage}>(contextContract, async (ctx, path) => {
      const effect = path[0] === 'importCapture' ? 'write' : 'read';
      await admit(ctx.request, effect);
      async function scoped<T>(read: (caller: typeof contextClient) => Promise<T>) {
        if (!options.contextResources && !options.contextUploads) return read(contextClient);
        const resources = await options.contextResources?.(ctx.request, project.projectId, effect) ?? project.feedback;
        const uploads = effect === 'read' ? await options.contextUploads?.(ctx.request, project.projectId) : undefined;
        const scoped = createContextService({resources, directory: project.contextDirectory ?? 'contexts', uploads});
        try {return await read(createContextCaller(scoped));}
        finally {scoped.stopAdmission(); await scoped.whenDrained();}
      }
      return {read: input => scoped(caller => caller.read(input)), importCapture(input) {
        if (input.capture.visual?.length) throw new ORPCError('BAD_REQUEST', {message: 'Upload Context images through the portable HTTP service first'});
        return scoped(caller => caller.importCapture(input));
      }};
    });
    return [project.projectId, new RPCHandler<{request: IncomingMessage}>({feedback, context: contextRouter}, {plugins: [new BodyLimitPlugin({maxBodySize: 20 * 1024 * 1024})]})] as const;
  }));
  return {routes: [{path: prefix, match: 'prefix'}],
    async handle(request, response) {
      const path = new URL(request.url ?? '/', 'http://localhost').pathname;
      if (!path.startsWith(prefix)) return false;
      const projectId = options.projectId ?? path.slice(prefix.length).split('/')[0]!, handler = handlers.get(projectId);
      if (stopped || !handler || request.headers['content-encoding']) {request.resume(); response.writeHead(stopped ? 503 : 403).end(); return true;}
      const work = (async () => {
        const origin = request.headers.origin;
        if (origin !== undefined) {
          if (!options.allowsOrigin || !await options.allowsOrigin(origin, projectId)) {request.resume(); response.writeHead(403).end(); return;}
          response.setHeader('access-control-allow-origin', origin); response.setHeader('vary', 'Origin');
        }
        if (request.method === 'OPTIONS') {
          const requested = request.headers['access-control-request-method'];
          const headers = String(request.headers['access-control-request-headers'] ?? '').toLowerCase().split(',').map(value => value.trim()).filter(Boolean);
          if (!origin || !['GET', 'POST'].includes(String(requested)) || headers.some(value => !['content-type', 'authorization'].includes(value))) {request.resume(); response.writeHead(403).end(); return;}
          response.writeHead(204, {'access-control-allow-methods': 'GET, POST', 'access-control-allow-headers': 'content-type, authorization'}).end(); return;
        }
        response.setHeader('cache-control', 'no-store'); response.setHeader('x-content-type-options', 'nosniff');
        const result = await handler.handle(request, response, {prefix: (options.projectId ? prefix.slice(0, -1) : prefix + projectId) as `/${string}`, context: {request}});
        if (!result.matched) {request.resume(); response.writeHead(404).end();}
      })();
      pending.add(work); try {await work;} finally {pending.delete(work);} return true;
    }, stopAdmission() {stopped = true;}, async whenDrained() {while (pending.size) await Promise.allSettled([...pending]);},
    async dispose() {stopped = true; await this.whenDrained(); for (const context of contexts) context.stopAdmission(); await Promise.all(contexts.map(context => context.whenDrained()));},
  };
}
