/** @aiPurpose Own portable Canvas object observations without exposing library instances. */
import {z} from 'zod';
const id = z.string().min(1).max(512);
export const canvasLibrarySchema = z.enum(['konva', 'fabric', 'pixi', 'three']);
export const canvasNodeSchema = z.strictObject({id, parentId: id.optional(), label: z.string().max(4096), type: z.string().max(512), businessId: z.string().max(4096).optional(),
  box: z.strictObject({x: z.number().finite(), y: z.number().finite(), width: z.number().finite().nonnegative(), height: z.number().finite().nonnegative()}).optional()});
export const canvasDetailSchema = z.strictObject({node: canvasNodeSchema, properties: z.json(), gaps: z.array(z.string()).max(64)});
export type CanvasNodeValue = z.infer<typeof canvasNodeSchema>;
export type CanvasDetailValue = z.infer<typeof canvasDetailSchema>;
export type CanvasLibrary = z.infer<typeof canvasLibrarySchema>;
