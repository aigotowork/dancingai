import type { ComponentIndexRecord, ComponentOperation } from "@dancingai/inspection-contracts/values";
import { cloneComponentIndexRecord } from "../component/component-index-snapshot.js";
import type { ComponentStateService } from "../state/component-state-service.js";
import type {
  OperationEvidenceCapture,
  OperationEvidenceFailure,
  OperationEvidencePhase,
  OperationEvidenceProviderRegistration,
  OperationEvidenceReference,
  OperationStateEvidence,
} from "./operation-contracts.js";
import {
  cloneAndValidateEvidenceReferences,
  cloneOperation,
  DEFAULT_OPERATION_BOUNDARY_LIMITS,
  OperationBoundaryError,
} from "./operation-snapshot.js";

export interface OperationEvidenceProviderRecord extends OperationEvidenceProviderRegistration {
  readonly generation: number;
}

export interface OperationEvidenceCollectionInput {
  readonly phase: OperationEvidencePhase;
  readonly invocationId: string;
  readonly component: ComponentIndexRecord;
  readonly operation: ComponentOperation;
  readonly signal: AbortSignal;
  readonly stateService?: Pick<ComponentStateService, "getComponentState">;
  readonly providers: readonly OperationEvidenceProviderRecord[];
  readonly now: () => number;
}

export async function captureOperationEvidence(
  input: OperationEvidenceCollectionInput,
): Promise<OperationEvidenceCapture> {
  const state = await captureStateEvidence(input.stateService, input.component.id);
  const references: OperationEvidenceReference[] = [];
  const errors: OperationEvidenceFailure[] = [];
  const seen = new Set<string>();
  const providers = [...input.providers].sort((left, right) => compareText(left.id, right.id));

  for (const provider of providers) {
    if (input.signal.aborted) {
      errors.push({
        providerId: provider.id,
        phase: input.phase,
        code: "aborted",
        message: "Evidence collection was aborted",
      });
      continue;
    }
    try {
      const providerReferences = cloneAndValidateEvidenceReferences(
        await provider.collect({
          phase: input.phase,
          invocationId: input.invocationId,
          component: cloneComponentIndexRecord(input.component),
          operation: cloneOperation(input.operation),
          signal: input.signal,
        }),
      );
      if (
        references.length + providerReferences.length >
        DEFAULT_OPERATION_BOUNDARY_LIMITS.maxEvidenceReferences
      ) {
        throw new OperationBoundaryError("too-many-evidence-references");
      }
      const providerKeys = providerReferences.map(
        (reference) => `${reference.kind}:${reference.id}`,
      );
      for (const key of providerKeys) {
        if (seen.has(key)) throw new OperationBoundaryError("duplicate-evidence-reference");
      }
      for (const key of providerKeys) seen.add(key);
      references.push(...providerReferences);
    } catch (error) {
      errors.push({
        providerId: provider.id,
        phase: input.phase,
        code: input.signal.aborted
          ? "aborted"
          : error instanceof OperationBoundaryError
            ? "invalid-result"
            : "provider-failed",
        message: messageFor(error),
      });
    }
  }

  return { state, references, errors, capturedAt: input.now() };
}

async function captureStateEvidence(
  stateService: Pick<ComponentStateService, "getComponentState"> | undefined,
  componentId: string,
): Promise<OperationStateEvidence> {
  if (stateService === undefined) {
    return { status: "unavailable", reason: "collector-not-registered" };
  }
  try {
    const result = await stateService.getComponentState(componentId);
    if (result.status === "found") return { status: "captured", snapshot: result.snapshot };
    if (result.status === "not-found") {
      return { status: "unavailable", reason: "component-not-found" };
    }
    if (result.status === "unavailable") {
      return { status: "unavailable", reason: "collector-not-registered" };
    }
    return { status: "error", message: result.error.message };
  } catch (error) {
    return { status: "error", message: messageFor(error) };
  }
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function messageFor(error: unknown): string {
  return (error instanceof Error ? error.message || error.name : "Operation request failed").slice(
    0,
    500,
  );
}
