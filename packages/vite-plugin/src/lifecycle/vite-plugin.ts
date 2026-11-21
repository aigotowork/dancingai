import {rendererBootstrapSource} from '../client-entry/renderer-bootstrap-source.js';
/** @aiPurpose Coordinate instrumentation, development registration and production exclusion. */
import { createLocalProjectRegistration } from "../local-project/registration.js";
import {createComponentRuntimeSource} from '../client-entry/component-runtime-source.js';
import { createNetworkCaptureSource } from "../client-entry/network-capture-source.js";
import type { LocalProjectIdentity } from "@dancingai/inspection/client";
import {
  createPageHostLifecycleSource,
  PAGE_HOST_LIFECYCLE,
  RESOLVED_PAGE_HOST_LIFECYCLE,
  resolveReviewPageHostEntry,
} from "../page-host/generated-source.js";
import nodePath from "node:path";
import type { Plugin, ResolvedConfig } from "vite";
import {
  createAdapterContextEntryLifecycleVirtualModule,
  isAdapterContextEntryModule,
  RESOLVED_VIRTUAL_ADAPTER_CONTEXT_ENTRY_LIFECYCLE_ID,
  type ResolvedAdapterContextEntry,
  resolveAdapterContextEntry,
  VIRTUAL_ADAPTER_CONTEXT_ENTRY_LIFECYCLE_ID,
} from "../adapter-context/generated-source.js";
import { resolveApplicationEntry } from "../application-entry/root-relative-entry.js";
import { authenticatedDependencyConfiguration } from "../application-entry/dependency-optimization.js";
import {
  CLIENT_ENTRY_MARKER,
  createClientEntrySource,
  createE2eInstallationOracleSource,
  RESOLVED_VIRTUAL_CLIENT_ENTRY_ID,
  RESOLVED_VIRTUAL_E2E_INSTALLATION_ORACLE_ID,
  VIRTUAL_CLIENT_ENTRY_ID,
  VIRTUAL_CLIENT_ENTRY_URL,
  VIRTUAL_E2E_INSTALLATION_ORACLE_ID,
} from "../client-entry/generated-source.js";
import {
  isGeneratedEntryPackageName,
  resolveGeneratedEntryPackage,
} from "../client-entry/resolve-package-entry.js";
import {
  createDefinitionRegistry,
  createDefinitionsVirtualModule,
  RESOLVED_VIRTUAL_DEFINITIONS_ID,
  VIRTUAL_DEFINITIONS_ID,
} from "../definitions/virtual-source.js";
import { analyzeHooks } from "../hooks/analyze-hooks.js";
import { createHookImportLoader } from "../hooks/import-resolution.js";
import {
  createHookSourceMapsVirtualModule,
  RESOLVED_VIRTUAL_HOOK_SOURCE_MAPS_ID,
  VIRTUAL_HOOK_SOURCE_MAPS_ID,
} from "../hooks/virtual-source.js";
import { createModuleRevision, normalizeSourceFile } from "../identity/use-site-id.js";
import {
  type DebugToolsPluginOptions,
  validateDebugToolsPluginOptions,
} from "../plugin-options.js";
import { createModulePolicy, type ModulePolicy } from "../policy/module-policy.js";
import {
  enforceProductionSourceMapOutput,
  type SourceMapOutputOptions,
  sanitizeBundleSourceMaps,
} from "../production/source-map-sanitizer.js";
import {
  createRuntimeReviewEntryLifecycleVirtualModule,
  isScreenshotProviderEntryModule,
  RESOLVED_VIRTUAL_RUNTIME_REVIEW_ENTRY_LIFECYCLE_ID,
  type ResolvedScreenshotProviderEntry,
  resolveScreenshotProviderEntry,
  VIRTUAL_RUNTIME_REVIEW_ENTRY_LIFECYCLE_ID,
} from "../runtime-review/generated-source.js";
import { analyzeStyleHints } from "../styles/analyze-style-hints.js";
import {
  createStyleHintRegistry,
  createStyleHintsVirtualModule,
  RESOLVED_VIRTUAL_STYLE_HINTS_ID,
  VIRTUAL_STYLE_HINTS_ID,
} from "../styles/virtual-source.js";
import { analyzeJsx } from "../transform/analyze-jsx.js";
import { emitTransform } from "../transform/emit-transform.js";
import {
  createTrustedDevelopmentBroker,
  type TrustedDevelopmentBroker,
} from "../trusted-host/broker.js";
import type { ResolvedTrustedDevelopmentHost } from "../trusted-host/contracts.js";
import { createTrustedClientBroker } from "../trusted-host/client-broker.js";
import { resolveTrustedDevelopmentHost } from "../trusted-host/options.js";

/** Creates Vite hooks for development instrumentation and build-time sanitization. */
export function createVitePlugin(options: DebugToolsPluginOptions): Plugin {
  const networkCaptureSource = createNetworkCaptureSource(options.networkCapture);
  const definitionRegistry = createDefinitionRegistry();
  const styleHintRegistry = createStyleHintRegistry();
  const e2eInstallationOracleActive = process.env.DANCINGAI_E2E_INSTALLATION_ORACLE === "1";
  let config: ResolvedConfig | undefined;
  let authentication: ResolvedTrustedDevelopmentHost | undefined;
  let broker: TrustedDevelopmentBroker | undefined;
  let clientBroker: TrustedDevelopmentBroker | undefined;
  const frameworkSources = new Map<string, string>();
  const hookSourceDependencies = new Map<string, Set<string>>();
  let localProject: ReturnType<typeof createLocalProjectRegistration> | undefined;
  let localProjectIdentity: LocalProjectIdentity | undefined;
  let policy: ModulePolicy | undefined;
  let projectRoot = process.cwd();
  let sourceRoot = projectRoot;
  let developmentActive = false;
  let adapterContextEntry: ResolvedAdapterContextEntry | undefined;
  let pageHostEntry: string | undefined;
  let pageHostFileId: string | undefined;
  let screenshotProviderEntry: ResolvedScreenshotProviderEntry | undefined;

  function injectClientEntry(html: string) {
    if (
      !developmentActive ||
      options.framework === "vinext" ||
      options.inject?.runtimeEntry === false ||
      html.includes(CLIENT_ENTRY_MARKER)
    )
      return html;
    return {
      html,
      tags: [
        ...(options.componentRuntime ? [{tag: "script", attrs: {"data-dancingai-renderer-bootstrap": "true"}, children: rendererBootstrapSource, injectTo: "head-prepend" as const}] : []),
        {
          tag: "script",
          attrs: {
            type: "module",
            src: config?.command === 'build' ? VIRTUAL_CLIENT_ENTRY_ID : VIRTUAL_CLIENT_ENTRY_URL,
            [CLIENT_ENTRY_MARKER]: "true",
          },
          injectTo: "head-prepend" as const,
        },
      ],
    };
  }

  return {
    name: "../index.js",
    enforce: "pre",
    apply: (_config, env) => options.enabled !== false || env.command === "build",
    config(inlineConfig, env) {
      if (env.command !== "build") return env.isPreview ? undefined : authenticatedDependencyConfiguration(inlineConfig, options);
      const root = nodePath.resolve(inlineConfig.root ?? process.cwd());
      const output = inlineConfig.build?.rollupOptions?.output as
        | SourceMapOutputOptions
        | SourceMapOutputOptions[]
        | undefined;
      return {
        build: {
          // Source locations are useful only when the generated artifact keeps
          // a standard map. Keep maps on by default; callers may explicitly
          // disable them for a deployment that owns a separate diagnostics
          // artifact. The sanitizer below still removes source text from
          // production maps.
          sourcemap: inlineConfig.build?.sourcemap ?? true,
          rollupOptions: {
            output: enforceProductionSourceMapOutput(output, root),
          },
        },
      };
    },
    async configResolved(resolved) {
      config = resolved;
      projectRoot = resolved.root ?? process.cwd();
      validateDebugToolsPluginOptions(options, resolved.command);
      sourceRoot = nodePath.resolve(projectRoot, options.sourceRoot ?? ".");
      const relativeRoot = nodePath.relative(sourceRoot, projectRoot);
      if (relativeRoot === ".." || relativeRoot.startsWith(`..${nodePath.sep}`) || nodePath.isAbsolute(relativeRoot))
        throw new TypeError("sourceRoot must contain the Vite application root");
      policy = createModulePolicy(sourceRoot, options);
      developmentActive = options.enabled !== false && (resolved.command === "serve" || options.componentRuntime?.includeInBuild === true);
      if (developmentActive && options.localProject) {
        const { projectId, appName } = await options.localProject.registration.readProject();
        for (const value of [projectId, appName]) {
          if (typeof value !== "string" || !value || value.length > 256 || value.trim() !== value || value.includes("\0"))
            throw new TypeError("Invalid local project metadata");
        }
        localProjectIdentity = Object.freeze({ projectId, appName });
      }
      if (developmentActive && options.authentication !== undefined) {
        if (options.inject?.runtimeEntry === false)
          throw new Error("authentication requires the generated runtime entry");
        const host = resolveTrustedDevelopmentHost(options.authentication, options.serverUrl, options.framework);
        const applicationEntry = host.applicationEntry === undefined ? undefined : resolveApplicationEntry(
          projectRoot,
          "authentication.applicationEntry",
          host.applicationEntry,
        ).importSpecifier;
        authentication = Object.freeze({ ...host, ...(applicationEntry === undefined ? {} : {applicationEntry}) });
      }
      adapterContextEntry =
        developmentActive &&
        options.inject?.runtimeEntry !== false &&
        options.adapterContextEntry !== undefined
          ? resolveAdapterContextEntry(projectRoot, options.adapterContextEntry)
          : undefined;
      pageHostEntry =
        developmentActive &&
        options.inject?.runtimeEntry !== false &&
        (!authentication || authentication.pageClient !== undefined) &&
        options.reviewPageHostEntry !== undefined
          ? resolveReviewPageHostEntry(projectRoot, options.reviewPageHostEntry)
          : undefined;
      screenshotProviderEntry =
        developmentActive &&
        options.inject?.runtimeEntry !== false &&
        options.screenshotProviderEntry !== undefined
          ? resolveScreenshotProviderEntry(projectRoot, options.screenshotProviderEntry)
          : undefined;
    },
    configureServer(server) {
      if (developmentActive && options.localProject) {
        localProject = createLocalProjectRegistration(options.localProject);
        server.middlewares.use(localProject.middleware);
        server.httpServer?.once("close", localProject.dispose);
      }
      if (!authentication) return;
      broker = createTrustedDevelopmentBroker(authentication);
      server.middlewares.use(broker.middleware);
      server.httpServer?.once("close", broker.dispose);
      if (authentication.pageClient) {
        clientBroker = createTrustedClientBroker(authentication.pageClient);
        server.middlewares.use(clientBroker.middleware);
        server.httpServer?.once("close", clientBroker.dispose);
      }
    },
    closeBundle() {
      localProject?.dispose();
      broker?.dispose();
      clientBroker?.dispose();
      frameworkSources.clear();
    },
    resolveId(source, importer) {
      if (developmentActive && frameworkSources.has(source)) return source;
      if (!developmentActive) return undefined;
      if (pageHostEntry !== undefined && source === PAGE_HOST_LIFECYCLE)
        return RESOLVED_PAGE_HOST_LIFECYCLE;
      if (
        pageHostEntry !== undefined &&
        source === pageHostEntry &&
        importer === RESOLVED_VIRTUAL_CLIENT_ENTRY_ID
      ) {
        return this.resolve(source, nodePath.join(projectRoot, "index.html"), {
          skipSelf: true,
        }).then((resolved) => {
          if (resolved === null)
            throw new Error(`Cannot resolve reviewPageHostEntry from application: ${source}`);
          pageHostFileId = resolved.id;
          return resolved;
        });
      }
      if (source === VIRTUAL_CLIENT_ENTRY_ID && options.inject?.runtimeEntry !== false) {
        return RESOLVED_VIRTUAL_CLIENT_ENTRY_ID;
      }
      if (source === VIRTUAL_E2E_INSTALLATION_ORACLE_ID && e2eInstallationOracleActive) {
        return RESOLVED_VIRTUAL_E2E_INSTALLATION_ORACLE_ID;
      }
      if (importer === RESOLVED_VIRTUAL_CLIENT_ENTRY_ID && isGeneratedEntryPackageName(source)) {
        try {
          return resolveGeneratedEntryPackage(source);
        } catch (packageResolutionError) {
          return this.resolve(source, importer, { skipSelf: true }).then((resolved) => {
            if (resolved !== null) return resolved.id;
            throw packageResolutionError;
          });
        }
      }
      if (source === VIRTUAL_DEFINITIONS_ID) return RESOLVED_VIRTUAL_DEFINITIONS_ID;
      if (
        source === VIRTUAL_ADAPTER_CONTEXT_ENTRY_LIFECYCLE_ID &&
        adapterContextEntry !== undefined
      ) {
        return RESOLVED_VIRTUAL_ADAPTER_CONTEXT_ENTRY_LIFECYCLE_ID;
      }
      if (
        source === VIRTUAL_RUNTIME_REVIEW_ENTRY_LIFECYCLE_ID &&
        screenshotProviderEntry !== undefined
      ) {
        return RESOLVED_VIRTUAL_RUNTIME_REVIEW_ENTRY_LIFECYCLE_ID;
      }
      if (source === VIRTUAL_STYLE_HINTS_ID && options.inject?.styleHints !== false) {
        return RESOLVED_VIRTUAL_STYLE_HINTS_ID;
      }
      if (source === VIRTUAL_HOOK_SOURCE_MAPS_ID && options.inject?.hookSourceMap !== false) {
        return RESOLVED_VIRTUAL_HOOK_SOURCE_MAPS_ID;
      }
      return undefined;
    },
    load(id) {
      if (!developmentActive) return null;
      if (frameworkSources.has(id)) return frameworkSources.get(id);
      if (id === RESOLVED_PAGE_HOST_LIFECYCLE && pageHostEntry !== undefined)
        return createPageHostLifecycleSource();
      if (id === RESOLVED_VIRTUAL_CLIENT_ENTRY_ID && options.inject?.runtimeEntry !== false) {
        if (options.componentRuntime) return createComponentRuntimeSource({...options.componentRuntime, ...(adapterContextEntry === undefined ? {} : {adapterContextEntry: adapterContextEntry.importSpecifier})});
        return createClientEntrySource({
          ...(authentication && options.framework === "vinext" ? {deferPageHost: true} : {}),
          ...(localProjectIdentity ? { localProject: { ...localProjectIdentity, status: options.localProject?.status !== false } } : {}),
          ...(pageHostEntry === undefined ? {} : { reviewPageHostEntry: pageHostEntry }),
          ...(authentication
            ? {
                authentication: {
                  basePath: authentication.basePath,
                  binding: authentication.binding,
                  ...(authentication.tokenStorageOrigin === undefined ? {} : {tokenStorageOrigin: authentication.tokenStorageOrigin}),
                  ...(authentication.applicationEntry === undefined ? {} : {applicationEntry: authentication.applicationEntry}),
                  deadlineMs: authentication.deadlineMs,
                  allowLanHttp: authentication.allowLanHttp === true,
                  ...(authentication.pageClient ? {pageClient: {
                    binding: authentication.pageClient.binding,
                    url: authentication.pageClient.url,
                    ...(authentication.pageClient.issueReaderOrigin === undefined ? {} : {issueReaderOrigin: authentication.pageClient.issueReaderOrigin}),
                  }} : {}),
                },
              }
            : {}),
          hookSourceMaps: options.inject?.hookSourceMap !== false,
          styleHints: options.inject?.styleHints !== false,
          e2eInstallationOracle: e2eInstallationOracleActive,
          ...(options.serverUrl === undefined ? {} : { serverUrl: options.serverUrl }),
          ...(options.projectId === undefined ? {} : { projectId: options.projectId }),
          ...(networkCaptureSource === undefined ? {} : { networkCaptureSource }),
          ...(adapterContextEntry === undefined ? {} : { adapterContextEntry }),
          ...(screenshotProviderEntry === undefined ? {} : { screenshotProviderEntry }),
        });
      }
      if (id === RESOLVED_VIRTUAL_E2E_INSTALLATION_ORACLE_ID && e2eInstallationOracleActive) {
        return createE2eInstallationOracleSource();
      }
      if (id === RESOLVED_VIRTUAL_DEFINITIONS_ID) return createDefinitionsVirtualModule();
      if (
        id === RESOLVED_VIRTUAL_ADAPTER_CONTEXT_ENTRY_LIFECYCLE_ID &&
        adapterContextEntry !== undefined
      ) {
        return createAdapterContextEntryLifecycleVirtualModule();
      }
      if (
        id === RESOLVED_VIRTUAL_RUNTIME_REVIEW_ENTRY_LIFECYCLE_ID &&
        screenshotProviderEntry !== undefined
      ) {
        return createRuntimeReviewEntryLifecycleVirtualModule();
      }
      if (id === RESOLVED_VIRTUAL_STYLE_HINTS_ID && options.inject?.styleHints !== false) {
        return createStyleHintsVirtualModule();
      }
      if (id === RESOLVED_VIRTUAL_HOOK_SOURCE_MAPS_ID && options.inject?.hookSourceMap !== false) {
        return createHookSourceMapsVirtualModule();
      }
      return null;
    },
    transformIndexHtml:
      options.authentication !== undefined && options.framework !== "vinext"
        ? {
            order: "pre",
            handler(html) {
              if (config?.command === "build" && options.authentication !== undefined) {
                const application = resolveApplicationEntry(
                  projectRoot,
                  "authentication.applicationEntry",
                  options.authentication.applicationEntry!,
                );
                return {
                  html,
                  tags: [
                    {
                      tag: "script",
                      attrs: { type: "module", src: application.importSpecifier },
                      injectTo: "body" as const,
                    },
                  ],
                };
              }
              if (!developmentActive) return html;
              if (/<script\b/i.test(html))
                throw new Error(
                  "Authenticated HTML must have no authored scripts; configure authentication.applicationEntry",
                );
              return injectClientEntry(html);
            },
          }
        : options.componentRuntime ? {order: 'pre', handler: injectClientEntry} : injectClientEntry,
    // Keep this hook ahead of other `enforce: "pre"` transforms such as React Refresh.
    transform: {
      order: "pre",
      async handler(source, id) {
        if (!config || !policy) return null;
        // vinext renders HTML in its server pipeline. Bootstrap the actual browser
        // graph before any framework dependency can evaluate React DOM.
        if (
          developmentActive && options.framework === "vinext" &&
          options.inject?.runtimeEntry !== false &&
          this.environment?.config.consumer === "client" &&
          (id === "\0virtual:vinext-app-browser-entry" || id === "\0virtual:vinext-client-entry")
        ) {
          if (authentication) {
            const gatedId = `\0virtual:dancingai-gated-${id.includes("app-browser") ? "app" : "pages"}`;
            frameworkSources.set(gatedId, source);
            return {code: `import { startFrameworkPageHost } from ${JSON.stringify(VIRTUAL_CLIENT_ENTRY_ID)};\nawait import(${JSON.stringify(gatedId)});\nawait startFrameworkPageHost(${id.includes("app-browser")});`, map: null};
          }
          return { code: `import ${JSON.stringify(VIRTUAL_CLIENT_ENTRY_ID)};\n${source}`, map: null };
        }
        if (
          developmentActive &&
          !hasUnsupportedQuery(id) &&
          pageHostFileId !== undefined &&
          id.split("?")[0] === pageHostFileId.split("?")[0]
        ) {
          return {
            code:
              source +
              `\nimport { notifyPageHostPruned } from ${JSON.stringify(PAGE_HOST_LIFECYCLE)};\nimport.meta.hot?.prune(notifyPageHostPruned);`,
            map: null,
          };
        }
        const command = config.command;
        const normalizedFile = normalizeSourceFile(sourceRoot, id);
        if (!normalizedFile) return null;
        const isDevelopmentModule =
          developmentActive &&
          // Server Components have no browser Fiber or Hook identity. SSR copies
          // of client components retain the same transform to avoid hydration drift.
          !(options.framework === "vinext" && this.environment?.name === "rsc") &&
          policy.isEligibleModule(id);
        const isDevelopmentTransform = isDevelopmentModule && options.inject?.debugId !== false;
        const isHookSourceMapTransform =
          isDevelopmentModule && options.inject?.hookSourceMap !== false;
        const isStyleHintTransform =
          isDevelopmentModule &&
          options.inject?.styleHints !== false &&
          options.inject?.debugId !== false;
        const isAdapterContextEntryTransform =
          developmentActive && isAdapterContextEntryModule(adapterContextEntry, id);
        const isScreenshotProviderEntryTransform =
          developmentActive && isScreenshotProviderEntryModule(screenshotProviderEntry, id);
        const isProductionSanitizer = command === "build" && !developmentActive && policy.isProductionCandidate(id);
        const isDevelopmentSanitizer =
          isDevelopmentModule &&
          options.inject?.debugId === false &&
          options.inject?.hookSourceMap === false;
        if (
          !isDevelopmentTransform &&
          !isHookSourceMapTransform &&
          !isStyleHintTransform &&
          !isAdapterContextEntryTransform &&
          !isScreenshotProviderEntryTransform &&
          !isProductionSanitizer &&
          !isDevelopmentSanitizer
        ) {
          return null;
        }

        if (hasUnsupportedQuery(id)) return null;
        const analysis = analyzeJsx({
          file: normalizedFile,
          source,
          includeMeta: options.inject?.debugMeta !== false,
          isEligibleComponent: policy.isEligibleComponent,
          isExcludedComponent: policy.isExcludedComponent,
        });
        const styleAnalysis = isStyleHintTransform
          ? analyzeStyleHints({ file: normalizedFile, source, useSites: analysis.useSites })
          : undefined;
        const hookDependencies = new Set<string>();
        const hookRegistrations = isHookSourceMapTransform
          ? (await analyzeHooks({
              file: normalizedFile,
              source,
              loadImport: createHookImportLoader({
                sourceRoot,
                resolve: (specifier, importer) => this.resolve(specifier, importer, { skipSelf: true }),
                addWatchFile: (file) => {
                  this.addWatchFile(file);
                  hookDependencies.add(file);
                },
              }),
            })).registrations
          : [];
        if (isHookSourceMapTransform) {
          if (hookDependencies.size) hookSourceDependencies.set(id, hookDependencies);
          else hookSourceDependencies.delete(id);
        }
        if (
          !isDevelopmentTransform &&
          !isHookSourceMapTransform &&
          !isStyleHintTransform &&
          !isAdapterContextEntryTransform &&
          !isScreenshotProviderEntryTransform &&
          !analysis.hasDebugAnnotations
        ) {
          return null;
        }
        const definitions = analysis.useSites.map((site) => site.definition);
        const moduleRevision = createModuleRevision(normalizedFile, [
          definitions,
          styleAnalysis?.useSites ?? [],
        ]);
        const emitted = emitTransform({
          source,
          moduleId: normalizedFile,
          ...(command === 'serve' ? {sourceMapFile: id.split('?')[0]} : {}),
          useSites: analysis.useSites,
          preambleEnd: analysis.preambleEnd,
          development: isDevelopmentTransform,
          registerImport: VIRTUAL_DEFINITIONS_ID,
          moduleRevision,
          hookRegistrations,
          hookRegisterImport: VIRTUAL_HOOK_SOURCE_MAPS_ID,
          ...(styleAnalysis === undefined
            ? {}
            : {
                styleHints: {
                  moduleId: normalizedFile,
                  moduleRevision,
                  useSites: styleAnalysis.useSites,
                  diagnostics: styleAnalysis.diagnostics,
                },
                styleHintRegisterImport: VIRTUAL_STYLE_HINTS_ID,
              }),
          pruneNotifications: [
            ...(isAdapterContextEntryTransform
              ? [
                  {
                    importSpecifier: VIRTUAL_ADAPTER_CONTEXT_ENTRY_LIFECYCLE_ID,
                    importedName: "notifyAdapterContextEntryPruned",
                    bindingBase: "__dancingaiNotifyAdapterContextEntryPruned",
                  },
                ]
              : []),
            ...(isScreenshotProviderEntryTransform
              ? [
                  {
                    importSpecifier: VIRTUAL_RUNTIME_REVIEW_ENTRY_LIFECYCLE_ID,
                    importedName: "notifyScreenshotProviderEntryPruned",
                    bindingBase: "__dancingaiNotifyScreenshotProviderEntryPruned",
                  },
                ]
              : []),
          ],
        });
        if (isDevelopmentTransform) {
          definitionRegistry.register({ moduleId: normalizedFile, moduleRevision, definitions });
        }
        if (styleAnalysis !== undefined) {
          styleHintRegistry.register({
            moduleId: normalizedFile,
            moduleRevision,
            useSites: styleAnalysis.useSites,
            diagnostics: styleAnalysis.diagnostics,
          });
        }
        return { code: emitted.code, map: emitted.map };
      },
    },
    hotUpdate({file, modules, timestamp, type}) {
      const updated = new Set(modules);
      const graph = this.environment.moduleGraph;
      for (const [importer, dependencies] of hookSourceDependencies) {
        if (!dependencies.has(file)) continue;
        const module = graph.getModuleById(importer);
        if (!module) continue;
        // A normal import update may only rewrite timestamps in cached output.
        // Embedded Hook metadata must be regenerated from the new dependency source.
        graph.invalidateModule(module, new Set(), timestamp, true);
        updated.add(module);
      }
      if (type === "delete") hookSourceDependencies.delete(file);
      return [...updated];
    },
    generateBundle(_outputOptions, bundle) {
      if (config?.command !== "build") return;
      sanitizeBundleSourceMaps(bundle, projectRoot);
    },
  };
}

function hasUnsupportedQuery(id: string): boolean {
  const query = id.split("?")[1] ?? "";
  return /(?:^|&)(?:raw|url|worker|inline)(?:&|=|$)/.test(query);
}
