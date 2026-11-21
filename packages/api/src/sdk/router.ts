/** @aiPurpose Bind official contract procedures to injected Clients with request-scoped host authority. */
import {isContractProcedure, type AnyContractRouter, type ContractRouterClient} from '@orpc/contract';
import {implement} from '@orpc/server';
/** @aiPurpose Forward every declared procedure through one admission resolver. @aiUsage resolve runs per operation; hosts own identity/permission checks and Providers retain domain validation. */
export function bindClientContract<T extends AnyContractRouter, C extends object>(contract: T, resolve: (context: C, path: readonly string[], input: unknown) => Promise<ContractRouterClient<T>>) {
  const binding = implement(contract).$context<C>();
  function bind(node: AnyContractRouter, builder: any, path: string[]): any {
    if (isContractProcedure(node)) return builder.handler(async ({input, context}: {input: unknown; context: C}) => {
      let target: any = await resolve(context, path, input);
      for (const segment of path) target = target[segment];
      return target(input);
    });
    return Object.fromEntries(Object.entries(node).map(([key, value]) => [key, bind(value, builder[key], [...path, key])]));
  }
  return bind(contract, binding, []);
}
