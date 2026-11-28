/** Project the active Page contract into an optional browser-native Document tool registry. */
import {z} from 'zod';
import type {BrowserPageDiscovery} from '@dancingai/inspection/objects/browser';
import type {DancingaiPageClient} from './publication.js';
import {describeBrowserPage} from './browser-catalog.js';

type Schema = Record<string, unknown>;
type Tool = {
  name: string;
  description: string;
  inputSchema: Schema;
  annotations: {readOnlyHint: boolean; untrustedContentHint: boolean; consequentialHint?: boolean};
  execute(input: unknown, options?: {signal?: AbortSignal}): Promise<unknown>;
};
type ModelContext = {registerTool(tool: Tool, options: {signal: AbortSignal}): Promise<void> | void};
type Status = BrowserPageDiscovery['webMcp'];
type NativeOperation = ReturnType<DancingaiPageClient['describe']>['operations'][number];
type Prepared = {status: 'registered'; name: string} | {status: 'fallback'; reason: string};

const name = z.string().min(1);
const catalogInput = z.strictObject({capability: name.optional(), offset: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(), limit: z.number().int().min(1).max(100).optional()});
const prepareInput = z.strictObject({method: name, register: z.boolean().optional(), include: z.array(z.enum(['output', 'errors'])).max(2).optional()});
const callInput = z.strictObject({method: name, input: z.json().optional()});
const preparationBudget = 24; // Only the cached registrations are bounded; dancingai_call covers every operation.
const operationName = (method: string) => `dancingai_op_${method.replace(/[^a-zA-Z0-9]/g, value => `_${value.codePointAt(0)!.toString(16)}_`)}`;
const label = (op: NativeOperation) => op.metadata.description ?? op.metadata.title ?? op.route.description ?? op.route.summary ?? op.id;
const staleScope = () => Object.assign(new Error('Original DancingAI Page scope ended. Discover the current page again.'), {code: 'STALE_SCOPE'});

function failure(error: unknown) {
  const value = error && typeof error === 'object' ? error as {code?: unknown; message?: unknown} : {};
  return {
    ok: false as const,
    error: {code: typeof value.code === 'string' ? value.code : error instanceof z.ZodError ? 'INVALID_INPUT' : 'TOOL_ERROR',
      message: typeof value.message === 'string' ? value.message : String(error)},
  };
}

export function registerPageWebMcp(document: Document, page: DancingaiPageClient, isActive: () => boolean) {
  const view = document.defaultView!;
  const lifetime = new view.AbortController();
  let status: Status = 'unsupported';
  let context: ModelContext | undefined;
  // A blocked or absent native interface must not change normal Page publication.
  try {context = (document as Document & {modelContext?: ModelContext}).modelContext;} catch {status = 'unavailable';}
  const registry = context;
  const cached = new Map<string, {controller: AbortController; registration: Promise<Prepared>}>();

  function assertCurrent(signal?: AbortSignal, registration?: AbortSignal) {
    if (lifetime.signal.aborted || registration?.aborted || !isActive() || !page.getStatus().current) throw staleScope();
    signal?.throwIfAborted();
  }
  function tool(description: Omit<Tool, 'execute'>, invoke: (args: unknown) => unknown, controller = lifetime): Tool {
    return {...description, async execute(input, options) {
      try {
        assertCurrent(options?.signal, controller.signal);
        // Keep domain results (including partial/unknown and receipts) intact. Do not replay or
        // replace the result of a dispatched call if the browser later stops waiting.
        const result = await invoke(input ?? {});
        return {ok: true, result: result === undefined ? null : result};
      } catch (error) {return failure(error);}
    }};
  }
  function startRegistration(value: Tool, signal: AbortSignal) {
    return Promise.resolve().then(() => {
      assertCurrent(undefined, signal);
      return registry!.registerTool(value, {signal});
    });
  }
  function prepareTool(operation: NativeOperation): Promise<Prepared> {
    const method = operation.id;
    const previous = cached.get(method);
    if (previous) {
      cached.delete(method);
      cached.set(method, previous);
      return previous.registration;
    }
    const schema = operation.inputSchema;
    if (!schema || schema.type !== 'object') return Promise.resolve({status: 'fallback', reason: 'This input schema has no object root; use dancingai_call with the original input.'});
    if (cached.size >= preparationBudget) {
      const [oldest, entry] = cached.entries().next().value!;
      cached.delete(oldest);
      entry.controller.abort();
    }
    const controller = new view.AbortController(), toolName = operationName(method);
    const description = tool({
      name: toolName,
      description: label(operation),
      inputSchema: schema,
      annotations: {
        readOnlyHint: operation.metadata.effect === 'read',
        untrustedContentHint: true,
        ...(operation.metadata.destructive || operation.metadata.effects?.includes('submit') ? {consequentialHint: true} : {}),
      },
    }, input => page.invoke({method, input}), controller);
    const registration = startRegistration(description, controller.signal).then((): Prepared => {
      assertCurrent(undefined, controller.signal);
      return {status: 'registered', name: toolName};
    }).catch((error: unknown): Prepared => {
      if (cached.get(method)?.controller === controller) cached.delete(method);
      controller.abort();
      return {status: 'fallback', reason: failure(error).error.message};
    });
    cached.set(method, {controller, registration});
    return registration;
  }
  function register<S extends z.ZodType>(
    name: string, description: string, schema: S, readOnlyHint: boolean, invoke: (input: z.output<S>) => unknown,
  ) {
    return startRegistration(tool({name, description, inputSchema: z.toJSONSchema(schema, {io: 'input'}), annotations: {readOnlyHint, untrustedContentHint: true}},
      input => invoke(schema.parse(input))), lifetime.signal);
  }
  function dispose() {
    lifetime.abort();
    for (const {controller} of cached.values()) controller.abort();
    cached.clear();
    status = 'unavailable';
    view.removeEventListener('pagehide', pagehide);
  }
  function pagehide(event: PageTransitionEvent) {if (!event.persisted) dispose();}

  if (typeof registry?.registerTool === 'function') {
    status = 'registering';
    view.addEventListener('pagehide', pagehide);
    const registrations = [
      register('dancingai_catalog', 'List the current DancingAI capability groups, or page through one group. Use dancingai_prepare for an exact operation schema.', catalogInput, true, input => {
        const summary = describeBrowserPage(page, status);
        if (!input.capability) return summary;
        const {operations} = page.describe({capability: input.capability, schemas: false});
        const offset = input.offset ?? 0, limit = input.limit ?? 20;
        return {
          capability: input.capability, total: operations.length,
          operations: operations.slice(offset, offset + limit).map(operation => ({
            id: operation.id, description: label(operation), effect: operation.metadata.effect,
            effects: operation.metadata.effects, availability: operation.availability,
          })),
          nextOffset: offset + limit < operations.length ? offset + limit : null,
        };
      }),
      register('dancingai_prepare', 'Read the exact native schema and effects of a DancingAI method. Optionally register its typed tool; this does not execute the method.', prepareInput, true, async input => {
        const {operations, diagnostics} = page.describe({method: input.method});
        const operation = operations[0];
        if (!operation) throw Object.assign(new Error(`Unknown method: ${input.method}`), {code: 'METHOD_NOT_FOUND'});
        const {outputSchema, errors, ...description} = operation;
        return {
          ...description, diagnostics,
          ...(input.include?.includes('output') ? {outputSchema} : {}),
          ...(input.include?.includes('errors') ? {errors} : {}),
          ...(input.register ? {tool: await prepareTool(operation)} : {}),
        };
      }),
      register('dancingai_call', 'Invoke any current DancingAI Page operation, including writes. Get its exact schema with dancingai_prepare first. Preserve any native request ID and receipt.', callInput, false, input => page.invoke(input)),
    ];
    void Promise.allSettled(registrations).then(results => {
      if (lifetime.signal.aborted) return;
      const count = results.filter(result => result.status === 'fulfilled').length;
      status = count === results.length ? 'ready' : count ? 'partial' : 'unavailable';
    });
  }
  return {status: () => status, dispose};
}
