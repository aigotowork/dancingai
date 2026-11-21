/** Server-owned inventory reads and caller-scoped cancellation; no Runtime capability. */
import { z } from "zod";
import { ComponentExplorationResultSchema } from "./component.js";

const requestKey = z.string().min(1).max(128).regex(/^[A-Za-z0-9][A-Za-z0-9._:-]*$/);
const requestId = z.string().min(1).max(256)
  .refine((value) => value.trim() === value && !value.includes("\0"));

export const CancellableComponentInventoryParamsSchema = z.object({
  requestKey,
  technical: z.boolean().optional(),
}).strict();
export const CancellableComponentInventoryResultSchema = ComponentExplorationResultSchema.options[0];
export const CancelComponentInventoryParamsSchema = z.object({ requestId, requestKey }).strict();
export const CancelComponentInventoryResultSchema = z.object({
  requestId,
  requestKey,
  status: z.enum(["requested", "not-pending"]),
}).strict();
