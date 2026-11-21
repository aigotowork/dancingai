/** Native oRPC operations plus executable constraints that require original request authority. */
import {oc, type AnyContractProcedure} from '@orpc/contract';
import type {ServiceMeta} from '@dancingai/service-contract';
import {z} from 'zod';
import type {SaasResultContext} from '../service/model.js';
import {RPC_ERROR_CODES} from '../transport/catalog.js';
import {isJsonValue, isRpcDataValue} from '../transport/json.js';
import {rpcErrorSchema} from './wire.js';
export interface InspectionResultContext extends SaasResultContext {sessionId?: string;}
export type InspectionResultConstraint = (value: unknown, params: never, context: InspectionResultContext) => boolean;
const constraints = new WeakMap<object, InspectionResultConstraint>();
export const inspectionErrorSchema = rpcErrorSchema;
const errors = Object.fromEntries(Object.values(RPC_ERROR_CODES).map(code => [code, {data: z.json().optional()}]));
/** Keep schemas structural/projectable; refinements retain professional safety and scope rules. */
export function inspectionOperation<I extends z.ZodType, O extends z.ZodType, S extends 'required' | 'forbidden'>(options: {
  params: I;
  result: O;
  session: S;
  validateParams?: (value: unknown) => boolean;
  correlate: (value: unknown, params: z.output<I>, context: InspectionResultContext) => boolean;
  meta: ServiceMeta;
}) {
  const params = options.params.refine(value => value === undefined || isRpcDataValue(value), 'Expected bounded JSON params').refine(value => !options.validateParams || options.validateParams(value), 'Invalid operation parameters');
  const sessionId = z.string().min(1).max(256).refine(value => value.trim() === value && !value.includes('\0'));
  const withSession = z.object({sessionId, params}).strict();
  const withoutSession = z.object({params}).strict();
  const input = (options.session === 'required' ? withSession : withoutSession) as S extends 'required' ? typeof withSession : typeof withoutSession;
  const procedure = oc.$meta<ServiceMeta>({}).errors(errors).meta(options.meta).input(input).output(options.result);
  constraints.set(procedure, options.correlate as InspectionResultConstraint);
  return procedure;
}
export function correlateInspectionResult(procedure: AnyContractProcedure, value: unknown, params: unknown, context: InspectionResultContext): boolean {
  try {return isJsonValue(value) && constraints.get(procedure)?.(value, params as never, context) === true;} catch {return false;}
}

/** No-param wire operations have an empty projectable envelope, never an undefined JSON field. */
export function inspectionNoParamsOperation<O extends z.ZodType, S extends 'required' | 'forbidden'>(options: {
  result: O;
  session: S;
  correlate: (value: unknown, params: undefined, context: InspectionResultContext) => boolean;
  meta: ServiceMeta;
}) {
  const sessionId = z.string().min(1).max(256).refine(value => value.trim() === value && !value.includes('\0'));
  const withSession = z.object({sessionId}).strict();
  const withoutSession = z.object({}).strict();
  const input = (options.session === 'required' ? withSession : withoutSession) as S extends 'required' ? typeof withSession : typeof withoutSession;
  const procedure = oc.$meta<ServiceMeta>({}).errors(errors).meta(options.meta).input(input).output(options.result);
  constraints.set(procedure, options.correlate as InspectionResultConstraint);
  return procedure;
}
