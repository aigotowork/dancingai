/** @aiPurpose Define one native contract for scoped object discovery, observation and borrowed operations. */
import {oc, type ContractRouterClient} from '@orpc/contract';
import {z} from 'zod';
import type {ServiceMeta} from '@dancingai/service-contract';
import {contextSnapshotSchema, contextVisualSchema, canvasDetailSchema, canvasLibrarySchema} from '@dancingai/inspection-contracts/context';
import {inspectionContract} from '@dancingai/inspection-contracts/protocol';
import {promptResourceInputSchema} from '../../feedback-ui/context-composer/native-contract.js';
import {localDetailSchema, resourceInfoSchema} from '../value-schemas.js';

const id = z.string().min(1).max(512);
export const objectKindSchema = z.enum(['html', 'component', 'local-component', 'canvas-object', 'state-source', 'resource']);
export const objectSourceRefSchema = z.strictObject({documentId: id, sourceId: id, scopeId: id, kind: objectKindSchema});
export const objectHandleSchema = objectSourceRefSchema.extend({id});
const box = z.strictObject({x: z.number().finite(), y: z.number().finite(), width: z.number().finite().nonnegative(), height: z.number().finite().nonnegative()});
const methods = z.array(z.string().min(1).max(256)).max(32);
export const objectSourceSchema = z.strictObject({source: objectSourceRefSchema, label: z.string(), library: canvasLibrarySchema.optional(), methods});
export const objectDescriptorSchema = z.strictObject({handle: objectHandleSchema, label: z.string(), type: z.string().optional(), parent: objectHandleSchema.optional(), box: box.optional(), methods});
const handleInput = z.strictObject({handle: objectHandleSchema});
export const objectImageSchema = promptResourceInputSchema.extend({source: z.literal('file'), mediaType: contextVisualSchema.unwrap().shape.mediaType});
const observed = {handle: objectHandleSchema, capturedAt: z.string()};
const readResult = z.discriminatedUnion('kind', [
  z.strictObject({...observed, kind: z.literal('html'), value: contextSnapshotSchema}),
  z.strictObject({...observed, kind: z.literal('component'), value: z.strictObject({detail: inspectionContract.get_component_exploration['~orpc'].outputSchema!, state: inspectionContract.get_component_state['~orpc'].outputSchema!})}),
  z.strictObject({...observed, kind: z.literal('local-component'), value: localDetailSchema}),
  z.strictObject({...observed, kind: z.literal('canvas-object'), value: canvasDetailSchema}),
  z.strictObject({...observed, kind: z.literal('state-source'), value: inspectionContract.get_global_state['~orpc'].outputSchema!}),
  z.strictObject({...observed, kind: z.literal('resource'), value: resourceInfoSchema}),
]).refine(value => value.kind === value.handle.kind, 'Observation kind must match its original handle');
const base = oc.$meta<ServiceMeta>({}).errors({UNAVAILABLE: {}, STALE_SCOPE: {}, NOT_FOUND: {}, LIMIT: {}, UNSUPPORTED: {}});
const read = (description: string) => base.meta({description, effect: 'read', effects: ['observe'], cli: false});
const nativeOperationParams = inspectionContract.invoke_component_operation['~orpc'].inputSchema!.shape.params;
const {componentId: _componentId, ...operationFields} = nativeOperationParams.shape;
const operationInput = z.strictObject(operationFields).refine(value => nativeOperationParams.safeParse({...value, componentId: 'object-handle'}).success, 'Invalid original operation parameters');
export const objectContract = {
  listSources: read('Discover bounded current DOM, React, Canvas, state and resource sources; no raw instances or cross-frame authority').input(z.strictObject({})).output(z.strictObject({items: z.array(objectSourceSchema).max(64), truncated: z.boolean(), gaps: z.array(z.string())})),
  query: read('Obtain scoped object handles from one discovered source; each page is a fresh bounded observation, not a stable snapshot').input(z.strictObject({source: objectSourceRefSchema, parent: objectHandleSchema.optional(), text: z.string().min(1).max(256).regex(/\S/).optional(), selector: z.string().min(1).max(4096).optional(), offset: z.number().int().min(0).max(2000).optional(), limit: z.number().int().min(1).max(200).optional()})).output(z.strictObject({items: z.array(objectDescriptorSchema).max(200), nextOffset: z.number().int().nonnegative().nullable(), truncated: z.boolean(), gaps: z.array(z.string())})),
  describe: read('Validate the original object and describe applicable native methods; methods reference this same contract').input(handleInput).output(objectDescriptorSchema),
  read: read('Read an original object through its domain provider; preserve typed native result variants and bounded observation gaps').input(handleInput).output(readResult),
  capture: read('Freeze an original object into the existing Notes resource input; no Notes write occurs').input(z.strictObject({handle: objectHandleSchema, screenshot: z.boolean().optional()})).output(promptResourceInputSchema),
  captureImage: read('Capture original selected HTML/React pixels or whole registered Canvas as a native image resource accepted by notes.addResource; missing pixels fail explicitly, no Notes or system clipboard write occurs').input(handleInput).output(objectImageSchema),
  getAtPoint: read('Resolve an object using the selected source native hit test, in viewport CSS pixels; bounds alone never establish a hit').input(z.strictObject({source: objectSourceRefSchema, x: z.number().finite(), y: z.number().finite()})).output(z.strictObject({handle: objectHandleSchema.nullable()})),
  getOperations: read('Discover original component operations and revision; other object kinds explicitly report unsupported').input(handleInput).output(z.union([
    z.strictObject({handle: objectHandleSchema, status: z.literal('supported'), discovery: inspectionContract.get_component_operations['~orpc'].outputSchema!}),
    z.strictObject({handle: objectHandleSchema, status: z.literal('unsupported'), reason: z.string()}),
  ])),
  invokeOperation: base.meta({...inspectionContract.invoke_component_operation['~orpc'].meta, description: 'Invoke one discovered original component operation; retain native revision, policy, confirmation, trace and unknown-outcome semantics', cli: false})
    .input(z.strictObject({handle: objectHandleSchema, operation: operationInput}))
    .output(inspectionContract.invoke_component_operation['~orpc'].outputSchema!),
};
export type ObjectHandle = z.infer<typeof objectHandleSchema>;
export type ObjectSourceRef = z.infer<typeof objectSourceRefSchema>;
export type ObjectSource = z.infer<typeof objectSourceSchema>;
export type ObjectDescriptor = z.infer<typeof objectDescriptorSchema>;
export type ObjectImage = z.infer<typeof objectImageSchema>;
export type ObjectClient = ContractRouterClient<typeof objectContract>;
