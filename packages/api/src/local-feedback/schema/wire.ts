/** @aiPurpose Derive correlated grant envelopes from native procedures without a second method or schema registry. */
import type {AnyContractProcedure, InferContractRouterInputs, InferContractRouterOutputs} from '@orpc/contract';
import {z} from 'zod';

/** @aiPurpose Type finite admitted host ports from native operations. @aiUsage The HTTP adapter owns transport uncertainty; native oRPC clients are exported separately. */
export type GrantOperations<C extends Record<string, AnyContractProcedure>> = {
  [M in keyof C]: (input: InferContractRouterInputs<C[M]>) => Promise<InferContractRouterOutputs<C[M]>>;
};

/** @aiPurpose Check native wire values at a legacy provider boundary without rewriting evidence. @aiUsage Return the original value after validation; never use parsed/stripped data as a replacement for provider output. */
export function checkedWireValue<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  if (!schema.safeParse(value).success) throw new TypeError('Provider returned an invalid grant-adapter value');
  return value as z.output<S>;
}

/** @aiPurpose Preserve each method/input/result relationship. @aiUsage Supply the original admission envelope; binding code still checks live grants and request correlation. */
export function grantEnvelopes<C extends Record<string, AnyContractProcedure>, I extends z.ZodRawShape, O extends z.ZodRawShape>(contract: C, requestBase: z.ZodObject<I>, responseBase: z.ZodObject<O>) {
  type Inputs = InferContractRouterInputs<C>;
  type Outputs = InferContractRouterOutputs<C>;
  type Request = {[M in keyof C & string]: z.output<typeof requestBase> & {method: M; input: Inputs[M]}}[keyof C & string];
  type Response = {[M in keyof C & string]: z.output<typeof responseBase> & {method: M; result: Outputs[M]}}[keyof C & string];
  const requests: z.ZodType[] = [], responses: z.ZodType[] = [];
  for (const [method, procedure] of Object.entries(contract)) {
    const {inputSchema, outputSchema} = procedure['~orpc'];
    if (!inputSchema || !outputSchema) throw new TypeError(`Grant operation requires input and output schemas: ${method}`);
    requests.push(requestBase.extend({method: z.literal(method), input: inputSchema as z.ZodType}).strict());
    responses.push(responseBase.extend({method: z.literal(method), result: outputSchema as z.ZodType}).strict());
  }
  if (!requests.length) throw new TypeError('Grant contract cannot be empty');
  return {
    request: z.union([requests[0]!, ...requests.slice(1)]) as z.ZodType<Request, Request>,
    response: z.union([responses[0]!, ...responses.slice(1)]) as z.ZodType<Response, Response>,
  };
}

/** @aiPurpose Project independent native schema resources with their own reference roots. @aiUsage Embedding preserves each converter-generated local recursive reference through its resource $id. */
export function grantSchemaDocument(schemas: Record<string, z.ZodType>, id: string) {
  return {$schema: 'http://json-schema.org/draft-07/schema#', $id: id,
    $defs: Object.fromEntries(Object.entries(schemas).map(([name, schema]) => [name, {
      ...z.toJSONSchema(schema, {target: 'draft-07', unrepresentable: 'throw', io: 'input'}), $id: `${id}:${name}`,
    }])),
  };
}
