import type { DebugDefinitionSnapshot, DebugUseSiteDefinition } from "@dancingai/inspection-contracts/values";

export interface ModuleDefinitionPayload {
  readonly moduleId: string;
  readonly moduleRevision: string;
  readonly definitions: readonly DebugUseSiteDefinition[];
}

/**
 * A bounded, DevReviewer-shaped projection of the authoritative definition snapshot.
 * It deliberately contains no mounted instance IDs or mutable module/HMR state.
 */
export interface DefinitionManifest {
  readonly version: "dancingai-identity/v1";
  readonly generation: number;
  readonly components: readonly DebugUseSiteDefinition[];
}

export interface DefinitionRegistry {
  register(payload: ModuleDefinitionPayload): void;
  remove(moduleId: string): void;
  getSnapshot(): DebugDefinitionSnapshot;
  getManifest(): DefinitionManifest;
  subscribe(listener: (snapshot: DebugDefinitionSnapshot) => void): () => void;
}
