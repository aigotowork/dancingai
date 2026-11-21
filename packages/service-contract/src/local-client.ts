/** @aiPurpose Bind native contracts to same-process calls with the same validation used by dynamic invocation. */
import {isContractProcedure, type AnyContractRouter, type ContractRouterClient} from '@orpc/contract';
import {implement, createProcedureClient} from '@orpc/server';
import {describeContract} from './describe.js';

export class LocalContractError extends Error {
  constructor(readonly code: 'INVALID_INPUT' | 'INVALID_OUTPUT' | 'UNAVAILABLE' | 'METHOD_NOT_FOUND', message: string) {super(message); this.name = 'LocalContractError';}
}
export type LocalContractHandlers = Readonly<Record<string, (input: never) => unknown>>;
/** @aiPurpose Derive typed and dynamic clients from one native router. @aiUsage Handlers own domain effects; availability is rechecked before dispatch, and output is validated. */
export function createLocalContractClient<T extends AnyContractRouter>(contract: T, implementation: object, options: {available?(method: string): string | undefined} = {}) {
  const handlers: Record<string, (input: never) => unknown> = Object.create(null);
  const ancestors = new Set<object>();
  function flatten(value: object, prefix = '') {
    if (ancestors.has(value)) throw TypeError(`Cyclic client implementation at ${prefix || '<root>'}`);
    ancestors.add(value);
    for (const [key, child] of Object.entries(value)) {const path = prefix ? `${prefix}.${key}` : key; if (typeof child === 'function') handlers[path] = child as (input: never) => unknown; else if (child && typeof child === 'object') flatten(child, path);}
    ancestors.delete(value);
  }
  flatten(implementation);
  const methods = new Map<string, {procedure: ReturnType<typeof findProcedure>; call(input?: unknown): Promise<unknown>}>();
  function findProcedure(node: AnyContractRouter) {if (!isContractProcedure(node)) throw TypeError('Expected native procedure'); return node;}
  function reason(method: string) {return !handlers[method] ? 'No provider is installed for this method' : options.available?.(method);}
  function build(node: AnyContractRouter, path: string[]): object {
    const result = Object.create(null) as Record<string, unknown>;
    for (const [key, child] of Object.entries(node)) {
      const next = [...path, key], method = next.join('.');
      if (!isContractProcedure(child)) {result[key] = build(child, next); continue;}
      const procedure = findProcedure(child);
      const native = createProcedureClient(implement(procedure).handler(async ({input}) => {
        const unavailable = reason(method);
        if (unavailable) throw new LocalContractError('UNAVAILABLE', unavailable);
        return handlers[method]!(input as never);
      }));
      const call = (input: unknown = {}) => native(structuredClone(input));
      methods.set(method, {procedure, call}); result[key] = call;
    }
    return Object.freeze(result);
  }
  const client = build(contract, []) as ContractRouterClient<T>;
  let description: ReturnType<typeof describeContract> | undefined;
  return {
    client,
    async invoke(method: string, input?: unknown): Promise<unknown> {
      const entry = methods.get(method);
      if (!entry) throw new LocalContractError('METHOD_NOT_FOUND', `Unknown method: ${method}`);
      return entry.call(input);
    },
    describe(filter: {capability?: string; method?: string; schemas?: boolean} = {}) {
      description ??= describeContract(contract);
      const selected = description.operations.filter(operation => (!filter.capability || operation.path[0] === filter.capability) && (!filter.method || operation.id === filter.method));
      const ids = new Set(selected.map(operation => operation.id));
      const schemas = filter.schemas === true || (filter.schemas !== false && !!filter.method);
      return structuredClone({
        diagnostics: description.diagnostics.filter(diagnostic => ids.has(diagnostic.operationId) && (schemas || diagnostic.severity === 'error')),
        operations: selected.map(operation => {
          const unavailable = reason(operation.id);
          const value = {...operation, availability: unavailable ? {status: 'unavailable' as const, reason: unavailable} : {status: 'available' as const}};
          if (!schemas) {delete value.inputSchema; delete value.outputSchema; value.errors = value.errors.map(({dataSchema: _schema, ...error}) => error);}
          return value;
        }),
      });
    },
  };
}
