import type { ComponentHookSourceMap, HookSourceMapRegistry } from "./contracts.js";

export const VIRTUAL_HOOK_SOURCE_MAPS_ID = "virtual:dancingai-hook-source-maps";
export const RESOLVED_VIRTUAL_HOOK_SOURCE_MAPS_ID = `\0${VIRTUAL_HOOK_SOURCE_MAPS_ID}`;

const MAX_HOOKS = 100;
const MAX_DIAGNOSTICS = 100;

export function createHookSourceMapRegistry(): HookSourceMapRegistry {
  const maps = new WeakMap<object, ComponentHookSourceMap>();
  return {
    register(component, sourceMap) {
      assertWeakKey(component);
      maps.set(component, freezeSourceMap(sourceMap));
    },
    get: (component) => maps.get(component),
  };
}

function assertWeakKey(component: object): void {
  if ((typeof component !== "object" || component === null) && typeof component !== "function") {
    throw new Error("Hook source map component must be an object or function");
  }
}

function freezeSourceMap(sourceMap: ComponentHookSourceMap): ComponentHookSourceMap {
  if (sourceMap.hooks.length > MAX_HOOKS) {
    throw new Error(`Hook source map cannot contain more than ${MAX_HOOKS} hooks`);
  }
  if (sourceMap.diagnostics.length > MAX_DIAGNOSTICS) {
    throw new Error(`Hook source map cannot contain more than ${MAX_DIAGNOSTICS} diagnostics`);
  }
  return Object.freeze({
    ...sourceMap,
    source: Object.freeze({ ...sourceMap.source }),
    hooks: Object.freeze(
      sourceMap.hooks.map((hook) =>
        Object.freeze({ ...hook, source: Object.freeze({ ...hook.source }) }),
      ),
    ),
    diagnostics: Object.freeze(
      sourceMap.diagnostics.map((diagnostic) =>
        Object.freeze({ ...diagnostic, source: Object.freeze({ ...diagnostic.source }) }),
      ),
    ),
  });
}

export function createHookSourceMapsVirtualModule(): string {
  return `const maps = new WeakMap();\nconst freezeMap = (sourceMap) => { if (sourceMap.hooks.length > ${MAX_HOOKS}) throw new Error("Hook source map cannot contain more than ${MAX_HOOKS} hooks"); if (sourceMap.diagnostics.length > ${MAX_DIAGNOSTICS}) throw new Error("Hook source map cannot contain more than ${MAX_DIAGNOSTICS} diagnostics"); return Object.freeze({ ...sourceMap, source: Object.freeze({ ...sourceMap.source }), hooks: Object.freeze(sourceMap.hooks.map((hook) => Object.freeze({ ...hook, source: Object.freeze({ ...hook.source }) }))), diagnostics: Object.freeze(sourceMap.diagnostics.map((diagnostic) => Object.freeze({ ...diagnostic, source: Object.freeze({ ...diagnostic.source }) }))) }); };\nexport function registerHookSourceMap(component, sourceMap) { if ((typeof component !== "object" || component === null) && typeof component !== "function") throw new Error("Hook source map component must be an object or function"); maps.set(component, freezeMap(sourceMap)); }\nexport function getHookSourceMap(component) { return maps.get(component); }\n`;
}
