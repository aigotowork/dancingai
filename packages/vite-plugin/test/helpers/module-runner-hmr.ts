import type { ViteDevServer } from "vite";
import type { ModuleRunner } from "vite/module-runner";

export function findAcceptingOwner(runner: ModuleRunner, dependency: string): string {
  for (const [owner, module] of runner.hmrClient?.hotModulesMap ?? []) {
    if (module.callbacks.some((callback) => callback.deps.includes(dependency))) return owner;
  }
  throw new Error(`No HMR owner accepts ${dependency}`);
}

export async function queueModuleUpdate(options: {
  readonly server: ViteDevServer;
  readonly runner: ModuleRunner;
  readonly modulePath: string;
  readonly moduleUrl: string;
  readonly acceptingOwner: string;
}): Promise<void> {
  for (const module of options.server.environments.ssr.moduleGraph.getModulesByFile(
    options.modulePath,
  ) ?? []) {
    options.server.environments.ssr.moduleGraph.invalidateModule(module);
  }
  for (const module of options.runner.evaluatedModules.getModulesByFile(options.modulePath) ?? []) {
    options.runner.evaluatedModules.invalidateModule(module);
  }
  await options.runner.hmrClient?.queueUpdate({
    type: "js-update",
    path: options.acceptingOwner,
    acceptedPath: options.moduleUrl,
    timestamp: Date.now(),
  });
}
