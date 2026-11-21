import type { DebugDefinitionSnapshot, DebugUseSiteDefinition } from "@dancingai/inspection-contracts/values";
import type {
  DefinitionManifest,
  DefinitionRegistry,
  ModuleDefinitionPayload,
} from "./contracts.js";

export const VIRTUAL_DEFINITIONS_ID = "virtual:dancingai-definitions";
export const RESOLVED_VIRTUAL_DEFINITIONS_ID = `\0${VIRTUAL_DEFINITIONS_ID}`;
export const DANCINGAI_IDENTITY_MANIFEST_VERSION = "dancingai-identity/v1" as const;

export function createDefinitionRegistry(): DefinitionRegistry {
  let modules = new Map<string, ModuleDefinitionPayload>();
  const listeners = new Set<(snapshot: DebugDefinitionSnapshot) => void>();
  let generation = 0;
  let snapshot: DebugDefinitionSnapshot = Object.freeze({
    generation,
    definitions: Object.freeze([]),
  });
  const publish = (candidateModules: ReadonlyMap<string, ModuleDefinitionPayload> = modules) => {
    const definitions = [...candidateModules.values()]
      .flatMap((entry) => entry.definitions)
      .sort(compareDefinitions);
    if (definitions.length > 10_000)
      throw new Error("Definition snapshot cannot contain more than 10,000 definitions");
    const ids = new Set<string>();
    for (const definition of definitions) {
      if (ids.has(definition.useSiteId))
        throw new Error(`Conflicting definition ID ${definition.useSiteId}`);
      ids.add(definition.useSiteId);
    }
    if (generation >= Number.MAX_SAFE_INTEGER)
      throw new Error("Definition generation exceeded the safe integer limit");
    const next = {
      generation: generation + 1,
      definitions: Object.freeze(definitions),
    };
    if (JSON.stringify(next.definitions) === JSON.stringify(snapshot.definitions)) {
      modules = new Map(candidateModules);
      return;
    }
    generation = next.generation;
    snapshot = Object.freeze(next);
    for (const listener of listeners) listener(snapshot);
  };
  return {
    register(payload) {
      const previous = modules.get(payload.moduleId);
      if (previous?.moduleRevision === payload.moduleRevision) return;
      const incomingIds = new Set<string>();
      for (const definition of payload.definitions) {
        if (incomingIds.has(definition.useSiteId))
          throw new Error(`Duplicate definition ID in module ${payload.moduleId}`);
        incomingIds.add(definition.useSiteId);
      }
      for (const existing of modules.values()) {
        if (existing.moduleId === payload.moduleId) continue;
        for (const definition of existing.definitions)
          if (incomingIds.has(definition.useSiteId))
            throw new Error(`Conflicting definition ID ${definition.useSiteId}`);
      }
      const candidate = new Map(modules);
      candidate.set(payload.moduleId, payload);
      publish(candidate);
      modules = candidate;
    },
    remove(moduleId) {
      if (!modules.has(moduleId)) return;
      const candidate = new Map(modules);
      candidate.delete(moduleId);
      publish(candidate);
      modules = candidate;
    },
    getSnapshot: () => snapshot,
    getManifest() {
      return Object.freeze({
        version: DANCINGAI_IDENTITY_MANIFEST_VERSION,
        generation: snapshot.generation,
        components: snapshot.definitions,
      }) satisfies DefinitionManifest;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

function compareDefinitions(a: DebugUseSiteDefinition, b: DebugUseSiteDefinition): number {
  return (
    a.source.file.localeCompare(b.source.file) ||
    a.source.line - b.source.line ||
    a.source.column - b.source.column ||
    a.useSiteId.localeCompare(b.useSiteId)
  );
}

export function createDefinitionsVirtualModule(): string {
  return `let modules = new Map();\nconst listeners = new Set();\nlet generation = 0;\nlet snapshot = Object.freeze({ generation, definitions: Object.freeze([]) });\nconst compare = (a, b) => a.source.file.localeCompare(b.source.file) || a.source.line - b.source.line || a.source.column - b.source.column || a.useSiteId.localeCompare(b.useSiteId);\nconst buildSnapshot = (candidate) => { const definitions = [...candidate.values()].flatMap((entry) => entry.definitions).sort(compare); if (definitions.length > 10000) throw new Error("Definition snapshot cannot contain more than 10000 definitions"); const ids = new Set(); for (const definition of definitions) { if (ids.has(definition.useSiteId)) throw new Error("Conflicting definition ID " + definition.useSiteId); ids.add(definition.useSiteId); } return Object.freeze(definitions); };\nconst publish = (candidate) => { const definitions = buildSnapshot(candidate); if (JSON.stringify(definitions) === JSON.stringify(snapshot.definitions)) { modules = candidate; return; } if (generation >= Number.MAX_SAFE_INTEGER) throw new Error("Definition generation exceeded the safe integer limit"); snapshot = Object.freeze({ generation: ++generation, definitions }); modules = candidate; for (const listener of listeners) listener(snapshot); };\nexport function registerDefinitionModule(payload) { const previous = modules.get(payload.moduleId); if (previous && previous.moduleRevision === payload.moduleRevision) return; const candidate = new Map(modules); candidate.set(payload.moduleId, payload); publish(candidate); }\nexport function removeDefinitionModule(moduleId) { if (!modules.has(moduleId)) return; const candidate = new Map(modules); candidate.delete(moduleId); publish(candidate); }\nexport const definitionSource = { getSnapshot: () => snapshot, subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); } };\nexport const definitionManifest = { getSnapshot: () => Object.freeze({ version: "dancingai-identity/v1", generation: snapshot.generation, components: snapshot.definitions }), subscribe(listener) { return definitionSource.subscribe(() => listener(definitionManifest.getSnapshot())); } };\n`;
}
