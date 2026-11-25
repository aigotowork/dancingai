/** @aiPurpose Model directory/Document grant values while reusing canonical Feedback payload schemas. */
import {z} from 'zod';
import * as s from '@dancingai/feedback/contract';

export const identity = z.string().min(1).max(256);
export const requestIdentity = z.string().min(1).max(200);
export const addressInput = z.strictObject({address: z.string()});
export const readInput = addressInput.extend({limit: z.number().optional(), refresh: z.literal('force').optional()});
export const root = z.strictObject({rootId: identity, label: z.string(), workspace: z.string(), writable: z.boolean()});
export const location = z.strictObject({origin: z.string(), instanceId: identity, rootId: identity, workspace: z.string(), directory: z.string(), address: z.string()});
export const session = z.strictObject({protocol: z.literal('local-feedback/v2'), instanceId: identity, roots: z.array(root), inspection: z.strictObject({clientPath: z.literal('/client')}).optional()});
export const document = z.strictObject({documentId: identity, url: z.string()});
export const bindInput = z.strictObject({rootId: identity, directory: z.string(), document: document.optional(), access: z.literal('read').optional()});
export const binding = bindInput.extend({bindingId: identity, instanceId: identity, writable: z.boolean()});
export const directories = z.strictObject({directory: z.string(), entries: z.array(z.string()), truncated: z.boolean()});
export const observation = z.strictObject({capturedAt: z.string(), selection: s.jsonObjectSchema, facts: s.jsonObjectSchema.optional(), runtime: s.jsonObjectSchema.optional()});
const materialShape = {name: z.string(), purpose: z.enum(['content', 'evidence']).optional()};
const availableMaterial = z.strictObject({...materialShape, state: z.literal('available'), mediaType: z.string(), base64: z.string()});
const unavailableMaterial = z.strictObject({...materialShape, state: z.literal('unavailable'), reason: z.string()});
export const materialInput = z.discriminatedUnion('state', [availableMaterial, unavailableMaterial]);
export const material = z.union([
  z.strictObject({name: z.string(), state: z.literal('saved'), resource: z.string(), path: z.string(), mediaType: z.string(), digest: z.string(), byteLength: z.number(), importResult: s.resourceImportResultSchema.optional()}),
  z.strictObject({name: z.string(), state: z.enum(['unavailable', 'unknown']), reason: z.string(), path: z.string().optional(), importResult: s.resourceImportResultSchema.optional()}),
]);
const submitShape = {requestId: requestIdentity, content: z.string(), author: z.string().optional(), resources: z.array(z.string()).optional()};
export const submitInput = z.strictObject({...submitShape, materials: z.array(materialInput).optional()});
export const saveInput = submitInput.extend({observation});
const compactMaterial = z.union([unavailableMaterial, availableMaterial.omit({base64: true}).extend({byteLength: z.number().optional(), digest: z.string().optional()})]);
export const submitIntent = z.strictObject({...submitShape, materials: z.array(compactMaterial).optional()});
export const saveIntent = submitIntent.extend({observation});
// Keep the v2 receipt readable by existing deployed clients after a successful write.
export const recipe = z.strictObject({address: z.string(), workspace: z.string(),
  storage: z.union([z.strictObject({kind: z.literal('files')}), z.strictObject({kind: z.literal('sqlite'), database: z.string(), busyTimeoutMs: z.number().optional()})]).optional(),
  connection: z.union([
    z.strictObject({origin: z.string(), projectId: z.string().optional(), spaceId: z.string().optional(), tokenEnv: z.string().optional(), nativeTokenEnv: z.string().optional(), clientOrigin: z.string().optional()}),
    z.strictObject({endpoint: z.string(), projectId: z.string().optional(), spaceId: z.string().optional(), tokenEnv: z.string().optional(), nativeTokenEnv: z.string().optional(), clientOrigin: z.string().optional()}),
  ]).optional(),
  executable: z.literal('icomment'), argv: z.array(z.string()), command: z.string(),
});
const saveResultShape = {target: z.string().optional(), materials: z.array(material), gaps: z.array(z.string())};
export const saveResult = z.discriminatedUnion('state', [
  z.strictObject({...saveResultShape, state: z.literal('saved'), address: z.string(), recipe}),
  z.strictObject({...saveResultShape, state: z.literal('refused'), effect: z.literal('none'), message: z.string()}),
  z.strictObject({...saveResultShape, state: z.literal('unknown'), originalRequest: z.union([saveIntent, submitIntent]), address: z.string().optional()}),
]);
export const mutationIntent = z.strictObject({requestId: requestIdentity, address: z.string().optional(), resource: z.string().optional(), content: z.string().optional(), author: z.string().optional(), target: s.targetSchema.optional(), resources: z.array(z.string()).optional(), status: z.string().optional()});
export const writeResult = s.writeResultSchema(s.addressValueSchema);
export const mutationResult = z.discriminatedUnion('state', [
  z.strictObject({state: z.literal('saved'), address: z.string(), nativeResult: writeResult}),
  z.strictObject({state: z.literal('refused'), effect: z.literal('none'), message: z.string()}),
  z.strictObject({state: z.literal('unknown'), requestId: requestIdentity, address: z.string().optional(), originalRequest: mutationIntent}),
]);
export const importIntent = z.strictObject({requestId: requestIdentity, name: z.string(), mediaType: z.string(), byteLength: z.number(), digest: z.string(), source: s.jsonObjectSchema.optional()});
export const importInput = importIntent.extend({base64: z.string()});
export const importResult = z.discriminatedUnion('state', [
  z.strictObject({state: z.literal('returned'), originalRequest: importIntent, result: s.resourceImportResultSchema}),
  z.strictObject({state: z.literal('refused'), effect: z.literal('none'), originalRequest: importIntent, message: z.string()}),
  z.strictObject({state: z.literal('unknown'), originalRequest: importIntent}),
]);
export const resourceContent = z.union([
  s.resourceContentSchema.options[0].omit({bytes: true}).extend({base64: z.string()}),
  s.resourceContentSchema.options[1].omit({bytes: true}).extend({base64: z.string()}),
  s.resourceContentSchema.options[2],
]);
export const reviewInput = z.strictObject({requestId: requestIdentity, address: z.string(), title: z.string(), content: z.string(), members: z.array(z.string()), author: z.string().optional()});
export const reviewMembersInput = z.strictObject({requestId: requestIdentity, address: z.string(), members: z.array(z.string())});
export const shareInput = s.shareSubmissionSchema.extend({requestId: requestIdentity});
export const handlingInput = s.currentDecisionInputSchema.extend({requestId: requestIdentity});
export const decisionInput = handlingInput.extend({choice: z.enum(['confirm', 'reopen'])});
export const shareAsset = z.strictObject({base64: z.string(), byteLength: z.number()});
/** @aiPurpose Keep transport knowledge outside canonical domain step effects. @aiUsage A returned result may still contain partial/unknown effects. */
export const domainResult = <R extends z.ZodType, I extends z.ZodType>(result: R, input: I) => {
  const shape = {scope: binding, originalRequest: input};
  return z.discriminatedUnion('state', [
    z.strictObject({...shape, state: z.literal('returned'), result}),
    z.strictObject({...shape, state: z.literal('refused'), effect: z.literal('none'), message: z.string()}),
    z.strictObject({...shape, state: z.literal('unknown')}),
  ]);
};
export const listInput = z.strictObject({scope: z.enum(['directory', 'subtree']), limit: z.number().optional(), refresh: z.literal('force').optional()});
export const savedPage = z.strictObject({document, observation, gaps: z.array(z.string())});
export const pageMetadata = savedPage.extend({referenceBase: z.literal('target-resource')});
export const rejection = z.strictObject({protocol: z.literal('local-feedback/v2'), admitted: z.literal(false), message: z.string()});
