/** Same-process oRPC caller; borrows service lifetime and never retries imports. */
import {implement, createRouterClient, ORPCError} from '@orpc/server';
import {contextContract, type ContextClient} from './operations.js';
import {contextImportResultSchema, contextReadResultSchema} from './schema.js';
import {validateContextCapture} from '../validation.js';
import type {ContextService} from '../contracts.js';
export function createContextCaller(service: ContextService): ContextClient {
  const binding = implement(contextContract);
  const router = binding.router({
    importCapture: binding.importCapture.handler(async ({input}) => {
      let result: unknown;
      try {result = await service.importCapture(input);} catch {throw new ORPCError('OUTCOME_UNKNOWN', {message: 'Context import outcome is unknown; inspect original steps before retrying.'});}
      const parsed = contextImportResultSchema.safeParse(result);
      if (!parsed.success) throw new ORPCError('OUTCOME_UNKNOWN', {message: 'Context import returned an invalid receipt; do not replay automatically.'});
      return parsed.data;
    }),
    read: binding.read.handler(async ({input}) => {
      const result = contextReadResultSchema.safeParse(await service.read(input.resourceAddress, input.lane));
      if (!result.success || result.data.resourceAddress !== input.resourceAddress || result.data.lane !== (input.lane ?? 'summary')) throw new ORPCError('SERVICE_UNAVAILABLE', {message: 'Context result differs from the requested original address or lane.'});
      return result.data;
    }),
  });
  const caller = createRouterClient(router);
  return {
    importCapture(input, ...options) {validateContextCapture(input.capture); return caller.importCapture(input, ...options);},
    read: caller.read,
  };
}
