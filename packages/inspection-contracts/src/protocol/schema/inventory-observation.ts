/** Explicit temporal inventory; the original inventory value schema remains unchanged. */
import { z } from "zod";
import { checkInventoryGeometryObservationConstraints } from "../component/inventory-observation.js";
import { isComponentUseSiteId } from "../component/use-site.js";
import { isRuntimeComponentId } from "../internal/validation.js";
import { ComponentExplorationResultSchema } from "./component.js";

export const COMPONENT_INVENTORY_OBSERVATION_CAPABILITY =
  "component-inventory-observation-v1" as const;
export const COMPONENT_INVENTORY_OBSERVATION_SEMANTICS = "association-before-geometry/v1" as const;
export const MAX_INVENTORY_OBSERVATION_TARGETS = 200;
export const MAX_INVENTORY_OBSERVATION_COMPONENTS = 1000;
export const MAX_INVENTORY_OBSERVATION_ROOTS = 16;
/** Leave space for the existing response envelope within the ordinary 1 MiB budget. */
export const MAX_INVENTORY_OBSERVATION_BYTES = 1_044_480;
export const MAX_INVENTORY_OBSERVATION_DURATION_MS = 2_147_483_647;

const count = (maximum: number) => z.number().int().min(0).max(maximum);
const offset = z.number().min(0).max(MAX_INVENTORY_OBSERVATION_DURATION_MS);
const identity = z
  .string()
  .min(1)
  .max(256)
  .refine((value) => value.trim() === value && !value.includes("\0"));
const rect = z
  .object({
    x: z.number().min(-10_000_000).max(10_000_000),
    y: z.number().min(-10_000_000).max(10_000_000),
    width: z.number().positive().max(10_000_000),
    height: z.number().positive().max(10_000_000),
  })
  .strict();

export const ComponentInventoryObservationParamsSchema = z
  .object({
    observationId: identity,
    technical: z.boolean().exactOptional(),
  })
  .strict();

export const InventoryObservationIntervalSchema = z
  .object({ startMs: offset, endMs: offset })
  .strict();
export const InventoryObservationGroupSchema = z
  .object({
    unitIndex: count(MAX_INVENTORY_OBSERVATION_TARGETS - 1),
    rootGroups: count(MAX_INVENTORY_OBSERVATION_TARGETS),
    association: InventoryObservationIntervalSchema,
    geometry: InventoryObservationIntervalSchema.nullable(),
  })
  .strict();

export const InventoryGeometryOutcomeSchema = z
  .object({
    componentId: z.string().refine(isRuntimeComponentId),
    useSiteId: z.string().refine(isComponentUseSiteId),
    groupIndex: count(MAX_INVENTORY_OBSERVATION_TARGETS - 1).nullable(),
    status: z.enum([
      "mounted-candidate",
      "not-found",
      "unsupported",
      "stale",
      "unmeasurable",
      "not-observed",
      "discarded",
    ]),
    reason: z
      .enum([
        "component-not-found",
        "unmounted",
        "association-unsupported",
        "invalid-layout",
        "membership-mismatch",
        "traversal-limit",
        "provider-unavailable",
        "association-invalidated",
        "index-changed",
        "index-not-ready",
        "index-unavailable",
        "no-eligible-root",
        "no-valid-rect",
        "not-in-final-graph",
        "use-site-changed",
      ])
      .nullable(),
    roots: z
      .object({
        sampled: count(MAX_INVENTORY_OBSERVATION_ROOTS),
        measured: count(MAX_INVENTORY_OBSERVATION_ROOTS),
        truncated: z.boolean(),
      })
      .strict(),
    rect: rect.nullable(),
  })
  .strict();

export const InventoryObservationCoverageSchema = z
  .object({
    initialComponentCount: count(MAX_INVENTORY_OBSERVATION_COMPONENTS),
    graphTruncated: z.boolean(),
    targetLimitReached: z.boolean(),
    unobservedComponents: count(MAX_INVENTORY_OBSERVATION_COMPONENTS),
    incompleteGroups: count(MAX_INVENTORY_OBSERVATION_TARGETS),
  })
  .strict();

export const InventoryGeometryObservationV1Schema = z
  .object({
    semantics: z.literal(COMPONENT_INVENTORY_OBSERVATION_SEMANTICS),
    observationId: identity,
    // Borrow the original inventory union variant, including all original summary fields.
    inventory: ComponentExplorationResultSchema.options[0],
    observation: z
      .object({
        startedAt: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
        durationMs: offset,
        groups: z.array(InventoryObservationGroupSchema).max(MAX_INVENTORY_OBSERVATION_TARGETS),
      })
      .strict(),
    geometry: z
      .object({
        outcomes: z.array(InventoryGeometryOutcomeSchema).max(MAX_INVENTORY_OBSERVATION_TARGETS),
      })
      .strict(),
    coverage: InventoryObservationCoverageSchema,
  })
  .strict()
  .refine((value: unknown): boolean => checkInventoryGeometryObservationConstraints(value));
