/** @aiPurpose Validate native remote values and retain unknown write intent without automatic replay. */
import {createORPCClient, ORPCError} from '@orpc/client';
import {isContractProcedure, type AnyContractRouter, type ContractRouterClient} from '@orpc/contract';
import type {z} from 'zod';
/** @aiPurpose Apply canonical schemas around a borrowed remote Client. @aiUsage Transport interruption or malformed write output preserves the exact request as OUTCOME_UNKNOWN; explicit admission/validation refusals remain refusals. */
export function checkedRemoteClient<T extends AnyContractRouter>(contract: T, client: ContractRouterClient<T>, before?: () => Promise<unknown>): ContractRouterClient<T> {
  return createORPCClient<ContractRouterClient<T>>({async call(path, input, options) {
    let procedure: any = contract, target: any = client;
    for (const segment of path) {procedure = procedure?.[segment]; target = target?.[segment];}
    if (!isContractProcedure(procedure) || typeof target !== 'function') throw new ORPCError('NOT_FOUND');
    const inputSchema = procedure['~orpc'].inputSchema as z.ZodType, outputSchema = procedure['~orpc'].outputSchema as z.ZodType;
    options.signal?.throwIfAborted(); inputSchema.parse(input); await before?.(); options.signal?.throwIfAborted();
    const originalRequest = structuredClone(input);
    try {return outputSchema.parse(await target(originalRequest, options));}
    catch (error) {
      const status = error !== null && typeof error === 'object' && 'status' in error ? error.status : undefined;
      if (procedure['~orpc'].meta.effect === 'write' && !(typeof status === 'number' && status >= 400 && status < 500)) throw new ORPCError('OUTCOME_UNKNOWN', {message: 'Write outcome is unknown; preserve the original request without replay.', data: {path, originalRequest}, cause: error});
      throw error;
    }
  }});
}
