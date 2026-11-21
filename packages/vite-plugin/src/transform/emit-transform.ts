import type { DebugUseSiteDefinition } from "@dancingai/inspection-contracts/values";
import MagicString from "magic-string";
import type { HookComponentRegistration } from "../hooks/contracts.js";
import { DANCINGAI_USE_SITE_MARKER } from "../identity/use-site-id.js";
import type { StyleHintModulePayload } from "../styles/contracts.js";
import type { JSXUseSite } from "./analyze-jsx.js";

export interface EmitOptions {
  readonly source: string;
  readonly moduleId: string;
  /** Vite resolves sourcemap sources relative to the transformed file, independently of source identity. */
  readonly sourceMapFile?: string;
  readonly useSites: readonly JSXUseSite[];
  readonly preambleEnd: number;
  readonly development: boolean;
  readonly registerImport: string;
  readonly moduleRevision: string;
  readonly hookRegistrations?: readonly HookComponentRegistration[];
  readonly hookRegisterImport?: string;
  readonly styleHints?: StyleHintModulePayload;
  readonly styleHintRegisterImport?: string;
  readonly pruneNotifications?: readonly PruneNotification[];
}

export interface PruneNotification {
  readonly importSpecifier: string;
  readonly importedName: string;
  readonly bindingBase: string;
}

export interface EmitResult {
  readonly code: string;
  readonly map: ReturnType<MagicString["generateMap"]>;
  readonly definitions: readonly DebugUseSiteDefinition[];
}

export function emitTransform(options: EmitOptions): EmitResult {
  const magic = new MagicString(options.source);
  const definitions = options.useSites.map((site) => site.definition);
  for (const site of options.useSites) {
    for (const range of site.removeRanges) magic.remove(range.start, range.end);
    if (!options.development) continue;
    if (site.createElement !== undefined) {
      emitCreateElementProps(magic, site.createElement, site.id);
    } else {
      const insertAt = findAttributeInsertion(options.source, site);
      const marker = JSON.stringify(site.id);
      magic.appendLeft(
        insertAt,
        ` ${DANCINGAI_USE_SITE_MARKER}={${marker}}`,
      );
    }
  }
  let preamble = "";
  const pruneStatements: string[] = [];
  if (options.development) {
    const payload = JSON.stringify({
      moduleId: options.moduleId,
      moduleRevision: options.moduleRevision,
      definitions,
    });
    const registerBinding = uniqueBinding(options.source, "__dancingaiRegisterDefinitionModule");
    const removeBinding = uniqueBinding(options.source, "__dancingaiRemoveDefinitionModule");
    preamble += `\nimport { registerDefinitionModule as ${registerBinding}, removeDefinitionModule as ${removeBinding} } from ${JSON.stringify(options.registerImport)};\n${registerBinding}(${payload});\n`;
    pruneStatements.push(`${removeBinding}(${JSON.stringify(options.moduleId)})`);
  }
  if ((options.hookRegistrations?.length ?? 0) > 0) {
    if (!options.hookRegisterImport) {
      throw new Error("Hook source map registrations require a virtual import");
    }
    const registerBinding = uniqueBinding(options.source, "__dancingaiRegisterHookSourceMap");
    preamble += `\nimport { registerHookSourceMap as ${registerBinding} } from ${JSON.stringify(options.hookRegisterImport)};\n`;
    const registrationsByPosition = new Map<number, HookComponentRegistration[]>();
    for (const registration of options.hookRegistrations ?? []) {
      const entries = registrationsByPosition.get(registration.insertAt) ?? [];
      entries.push(registration);
      registrationsByPosition.set(registration.insertAt, entries);
    }
    for (const [insertAt, registrations] of registrationsByPosition) {
      const emitted = registrations
        .map(
          (registration) =>
            `${registerBinding}(${registration.bindingName}, ${JSON.stringify(registration.sourceMap)});`,
        )
        .join("\n");
      magic.appendLeft(insertAt, `\n${emitted}\n`);
    }
  }
  if (options.styleHints !== undefined) {
    if (!options.styleHintRegisterImport) {
      throw new Error("Style hint registrations require a virtual import");
    }
    const registerBinding = uniqueBinding(options.source, "__dancingaiRegisterStyleHintModule");
    const removeBinding = uniqueBinding(
      `${options.source}${registerBinding}`,
      "__dancingaiRemoveStyleHintModule",
    );
    preamble += `\nimport { registerStyleHintModule as ${registerBinding}, removeStyleHintModule as ${removeBinding} } from ${JSON.stringify(options.styleHintRegisterImport)};\n${registerBinding}(${JSON.stringify(options.styleHints)});\n`;
    pruneStatements.push(`${removeBinding}(${JSON.stringify(options.moduleId)})`);
  }
  for (const notification of options.pruneNotifications ?? []) {
    const notifyBinding = uniqueBinding(options.source, notification.bindingBase);
    preamble += `\nimport { ${notification.importedName} as ${notifyBinding} } from ${JSON.stringify(notification.importSpecifier)};\n`;
    pruneStatements.push(`${notifyBinding}()`);
  }
  if (pruneStatements.length > 0) {
    preamble += `\nimport.meta.hot?.prune(() => { ${pruneStatements.join("; ")}; });\n`;
  }
  if (preamble) {
    if (options.preambleEnd === 0) magic.prepend(preamble.slice(1));
    else magic.appendRight(options.preambleEnd, preamble);
  }
  return {
    code: magic.toString(),
    map: magic.generateMap({ hires: true, source: options.sourceMapFile ?? options.moduleId, includeContent: false }),
    definitions,
  };
}

/** Inserts only object syntax, preserving existing properties, comments, and trailing commas. */
function emitCreateElementProps(
  magic: MagicString,
  props: NonNullable<JSXUseSite["createElement"]>,
  id: string,
): void {
  const marker = JSON.stringify(id);
  const properties = `${JSON.stringify(DANCINGAI_USE_SITE_MARKER)}: ${marker}`;
  if (props.propsStart === props.propsEnd) {
    magic.appendLeft(props.propsStart, `, { ${properties} }`);
  } else if (props.propsIsNull) {
    magic.overwrite(props.propsStart, props.propsEnd, `{ ${properties} }`);
  } else {
    const prefix = props.lastPropertyEnd === undefined ? "" : ", ";
    magic.appendLeft(props.lastPropertyEnd ?? props.propsStart + 1, `${prefix}${properties}`);
  }
}

function uniqueBinding(source: string, base: string): string {
  let candidate = base;
  while (new RegExp(`\\b${candidate}\\b`).test(source)) candidate += "_";
  return candidate;
}

function findAttributeInsertion(source: string, site: JSXUseSite): number {
  const close = site.end - 1;
  if (close < site.start || source[close] !== ">") return site.tagEnd;
  const slash = source[close - 1] === "/" ? 1 : 0;
  return close - slash;
}
