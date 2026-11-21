import type {
  StyleHintModulePayload,
  StyleHintRegistry,
  StyleHintSnapshot,
  StyleSourceHint,
} from "./contracts.js";

export const VIRTUAL_STYLE_HINTS_ID = "virtual:dancingai-style-hints";
export const RESOLVED_VIRTUAL_STYLE_HINTS_ID = `\0${VIRTUAL_STYLE_HINTS_ID}`;

export function createStyleHintRegistry(): StyleHintRegistry {
  let modules = new Map<string, StyleHintModulePayload>();
  const listeners = new Set<(snapshot: StyleHintSnapshot) => void>();
  let generation = 0;
  let snapshot: StyleHintSnapshot = Object.freeze({
    generation,
    hintsByUseSite: Object.freeze({}),
    diagnosticsByModule: Object.freeze({}),
  });

  const publish = (candidate: ReadonlyMap<string, StyleHintModulePayload>) => {
    const hintsByUseSite: Record<string, readonly StyleSourceHint[]> = {};
    const diagnosticsByModule: Record<
      string,
      NonNullable<StyleHintModulePayload["diagnostics"]>
    > = {};
    for (const [moduleId, payload] of candidate) {
      if (payload.useSites.length > 10_000) {
        throw new Error("Style hint module cannot contain more than 10,000 use-sites");
      }
      for (const useSite of payload.useSites) {
        if (useSite.hints.length > 64) {
          throw new Error(
            `Style hints cannot contain more than 64 values for ${useSite.useSiteId}`,
          );
        }
        for (const hint of useSite.hints) {
          validateHintText(hint);
          if (hint.declarations !== undefined && Object.keys(hint.declarations).length > 64) {
            throw new Error("Style hint declarations cannot contain more than 64 entries");
          }
          for (const [name, value] of Object.entries(hint.declarations ?? {})) {
            if (name.length > 256 || value.length > 256) {
              throw new Error("Style hint declaration text cannot exceed 256 UTF-16 code units");
            }
          }
        }
        if (hintsByUseSite[useSite.useSiteId] !== undefined) {
          throw new Error(`Conflicting style hint ID ${useSite.useSiteId}`);
        }
        hintsByUseSite[useSite.useSiteId] = Object.freeze(
          useSite.hints.map((hint) => freezeHint(hint)),
        );
      }
      if (payload.diagnostics?.length) {
        diagnosticsByModule[moduleId] = Object.freeze([...payload.diagnostics]);
      }
    }
    if (
      JSON.stringify(hintsByUseSite) === JSON.stringify(snapshot.hintsByUseSite) &&
      JSON.stringify(diagnosticsByModule) === JSON.stringify(snapshot.diagnosticsByModule)
    ) {
      modules = new Map(candidate);
      return;
    }
    snapshot = Object.freeze({
      generation: ++generation,
      hintsByUseSite: Object.freeze(hintsByUseSite),
      diagnosticsByModule: Object.freeze(diagnosticsByModule),
    });
    modules = new Map(candidate);
    for (const listener of listeners) listener(snapshot);
  };

  return {
    register(payload) {
      const previous = modules.get(payload.moduleId);
      if (previous?.moduleRevision === payload.moduleRevision) return;
      const candidate = new Map(modules);
      candidate.set(payload.moduleId, payload);
      publish(candidate);
    },
    remove(moduleId) {
      if (!modules.has(moduleId)) return;
      const candidate = new Map(modules);
      candidate.delete(moduleId);
      publish(candidate);
    },
    getSnapshot: () => snapshot,
    getStyleSourceHints(useSiteId) {
      return snapshot.hintsByUseSite[useSiteId] ?? [];
    },
    getDiagnostics(moduleId) {
      if (moduleId !== undefined) return snapshot.diagnosticsByModule[moduleId] ?? [];
      return Object.values(snapshot.diagnosticsByModule).flat();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

function freezeHint(hint: StyleSourceHint): StyleSourceHint {
  return Object.freeze({
    ...hint,
    ...(hint.source === undefined ? {} : { source: Object.freeze({ ...hint.source }) }),
    ...(hint.declarations === undefined
      ? {}
      : { declarations: Object.freeze({ ...hint.declarations }) }),
  });
}

function validateHintText(hint: StyleSourceHint): void {
  if (hint.className !== undefined && hint.className.length > 256) {
    throw new Error("Style hint className cannot exceed 256 UTF-16 code units");
  }
  if (hint.moduleName !== undefined && hint.moduleName.length > 256) {
    throw new Error("Style hint moduleName cannot exceed 256 UTF-16 code units");
  }
  if (hint.source?.file !== undefined && hint.source.file.length > 1024) {
    throw new Error("Style hint source file cannot exceed 1024 UTF-16 code units");
  }
}

export function createStyleHintsVirtualModule(): string {
  return [
    "let modules = new Map();",
    "const listeners = new Set();",
    "let generation = 0;",
    "let snapshot = Object.freeze({ generation, hintsByUseSite: Object.freeze({}), diagnosticsByModule: Object.freeze({}) });",
    "const freezeHint = (hint) => Object.freeze({ ...hint, ...(hint.source === undefined ? {} : { source: Object.freeze({ ...hint.source }) }), ...(hint.declarations === undefined ? {} : { declarations: Object.freeze({ ...hint.declarations }) }) });",
    "const validateHintText = (hint) => { if (hint.className !== undefined && hint.className.length > 256) throw new Error('Style hint className cannot exceed 256 UTF-16 code units'); if (hint.moduleName !== undefined && hint.moduleName.length > 256) throw new Error('Style hint moduleName cannot exceed 256 UTF-16 code units'); if (hint.source?.file !== undefined && hint.source.file.length > 1024) throw new Error('Style hint source file cannot exceed 1024 UTF-16 code units'); for (const [name, value] of Object.entries(hint.declarations ?? {})) { if (name.length > 256 || value.length > 256) throw new Error('Style hint declaration text cannot exceed 256 UTF-16 code units'); } };",
    "const publish = (candidate) => { const hintsByUseSite = {}; const diagnosticsByModule = {}; for (const [moduleId, payload] of candidate) { if (payload.useSites.length > 10000) throw new Error('Style hint module cannot contain more than 10000 use-sites'); for (const useSite of payload.useSites) { if (useSite.hints.length > 64) throw new Error('Style hints cannot contain more than 64 values'); for (const hint of useSite.hints) { validateHintText(hint); if (hint.declarations !== undefined && Object.keys(hint.declarations).length > 64) throw new Error('Style hint declarations cannot contain more than 64 entries'); } if (hintsByUseSite[useSite.useSiteId] !== undefined) throw new Error('Conflicting style hint ID ' + useSite.useSiteId); hintsByUseSite[useSite.useSiteId] = Object.freeze(useSite.hints.map(freezeHint)); } if (payload.diagnostics?.length) diagnosticsByModule[moduleId] = Object.freeze([...payload.diagnostics]); } if (JSON.stringify(hintsByUseSite) === JSON.stringify(snapshot.hintsByUseSite) && JSON.stringify(diagnosticsByModule) === JSON.stringify(snapshot.diagnosticsByModule)) { modules = candidate; return; } snapshot = Object.freeze({ generation: ++generation, hintsByUseSite: Object.freeze(hintsByUseSite), diagnosticsByModule: Object.freeze(diagnosticsByModule) }); modules = candidate; for (const listener of listeners) listener(snapshot); };",
    "export function registerStyleHintModule(payload) { const previous = modules.get(payload.moduleId); if (previous && previous.moduleRevision === payload.moduleRevision) return; const candidate = new Map(modules); candidate.set(payload.moduleId, payload); publish(candidate); }",
    "export function removeStyleHintModule(moduleId) { if (!modules.has(moduleId)) return; const candidate = new Map(modules); candidate.delete(moduleId); publish(candidate); }",
    "export function getStyleSourceHints(useSiteId) { return snapshot.hintsByUseSite[useSiteId] ?? []; }",
    "export function getStyleHintDiagnostics(moduleId) { if (moduleId !== undefined) return snapshot.diagnosticsByModule[moduleId] ?? []; return Object.values(snapshot.diagnosticsByModule).flat(); }",
    "export const styleHintSource = { getSnapshot: () => snapshot, getStyleSourceHints, getDiagnostics: getStyleHintDiagnostics, subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); } };",
    "",
  ].join("\n");
}
