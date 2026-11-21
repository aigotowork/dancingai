import picomatch from "picomatch";
import type { DebugToolsPluginOptions } from "../plugin-options.js";

export interface ModulePolicy {
  readonly isEligibleModule: (id: string) => boolean;
  readonly isProductionCandidate: (id: string) => boolean;
  readonly isEligibleComponent: (name: string) => boolean;
  readonly isExcludedComponent: (name: string) => boolean;
}

const DEFAULT_INCLUDE = ["src/**/*.{jsx,tsx}"];
const OWNERSHIP_EXCLUDE = ["**/node_modules/**", "**/.vite/**", "**/.vinext/**", "**/.next/**", "**/dist/**", "**/build/**"];
const DEFAULT_DEVELOPMENT_EXCLUDE = [
  "**/*.d.ts",
  "**/*.{test,spec,fixture}.{js,jsx,ts,tsx}",
  "**/{fixtures,__fixtures__,generated}/**",
];

export function createModulePolicy(root: string, options: DebugToolsPluginOptions): ModulePolicy {
  const normalize = (value: string) => value.replace(/\\/g, "/").replace(/^\.\//, "");
  const relative = (id: string) => {
    const path = normalize(id).split("?")[0]?.split("#")[0] ?? "";
    const rootPath = normalize(root).replace(/\/$/, "");
    if (path.startsWith(`${rootPath}/`)) return path.slice(rootPath.length + 1);
    return path;
  };
  const matcher = (pattern: string) => picomatch(pattern, { dot: true });
  const include = (options.include?.length ? options.include : DEFAULT_INCLUDE).map(matcher);
  const ownershipExclude = OWNERSHIP_EXCLUDE.map(matcher);
  const exclude = [...DEFAULT_DEVELOPMENT_EXCLUDE, ...(options.exclude ?? [])].map(matcher);
  const componentInclude = options.components?.include?.map(matcher);
  const componentExclude = options.components?.exclude?.map(matcher) ?? [];
  const inRoot = (id: string) => {
    const value = relative(id);
    return (
      Boolean(value) && !value.startsWith("/") && !value.startsWith("../") && !id.startsWith("\0")
    );
  };
  const extension = (id: string) => /\.(jsx|tsx)$/.test(id.split("?")[0] ?? "");
  return {
    isEligibleModule(id) {
      const value = relative(id);
      return (
        inRoot(id) &&
        extension(id) &&
        include.some((match) => match(value)) &&
        !ownershipExclude.some((match) => match(value)) &&
        !exclude.some((match) => match(value))
      );
    },
    isProductionCandidate(id) {
      const value = relative(id);
      return inRoot(id) && extension(id) && !ownershipExclude.some((match) => match(value));
    },
    isEligibleComponent(name) {
      return componentInclude === undefined || componentInclude.some((match) => match(name));
    },
    isExcludedComponent(name) {
      return componentExclude.some((match) => match(name));
    },
  };
}
