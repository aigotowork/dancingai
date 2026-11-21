/** @aiPurpose Verify installed public Vite options and host ports remain compatible with Client declarations. */
import mountDevtoolsPageHost from "@dancingai/inspection-page/host";
import type {
  ClientScreenshotHostRegistration,
  ClientScreenshotProvider,
  InstallDebugToolsOptions,
} from "@dancingai/inspection/client";
import {
  createServerTicketIssuer,
  createTrustedClientBroker,
  createTrustedExtensionBroker,
  type DebugToolsPluginOptions,
  type ReviewPageHostMount,
  type ReviewPageHostOptions,
  debugToolsPlugin,
} from "@dancingai/vite-plugin";

declare const screenshotProvider: ClientScreenshotProvider;
declare const screenshotHost: ClientScreenshotHostRegistration;

const hostAwareScreenshotEntry = {
  default: screenshotProvider,
  screenshotHost,
};

const selectedMount: ReviewPageHostMount = mountDevtoolsPageHost;
declare const hostOptions: ReviewPageHostOptions;
hostOptions.closeHost();
void selectedMount;

const options: DebugToolsPluginOptions = {
  networkCapture: {
    request: true, response: true, urlIncludes: ["/api/"], methods: ["POST"],
    maxBodyBytes: 8192, maxTotalBytes: 32768, maxConcurrentReads: 2, timeoutMs: 500,
  },
  reviewPageHostEntry: "@dancingai/inspection-page/host",
  adapterContextEntry: "src/dancingai-adapter-context.ts",
  screenshotProviderEntry: "src/dancingai-screenshot-provider.ts",
  inject: { debugId: true, debugMeta: true },
  serverUrl: "wss://debug.example/runtime",
  authentication: {
    binding: {
      role: "runtime",
      profile: "durable-v1",
      projectId: "project",
      reviewSessionId: "review",
      origin: "http://127.0.0.1:43921",
    },
    applicationEntry: "/src/main.tsx",
    authorizeDocument: ({ request, documentId, binding, signal }) => {
      void request;
      void documentId;
      void binding;
      void signal;
      return false;
    },
    issueTicket: async ({ binding, signal }) => {
      void binding;
      void signal;
      return undefined;
    },
  },
};

const plugin = debugToolsPlugin(options);
declare const clientNetworkCapture: InstallDebugToolsOptions["networkCapture"];
const viteNetworkCapture: DebugToolsPluginOptions["networkCapture"] = clientNetworkCapture;
const sameClientNetworkCapture: InstallDebugToolsOptions["networkCapture"] = viteNetworkCapture;
void sameClientNetworkCapture;
void plugin;
void hostAwareScreenshotEntry;

const issuer = createServerTicketIssuer({
  serverOrigin: "https://debug.example",
  credential: "node-only-example-credential",
});
const broker = createTrustedClientBroker({
  binding: {
    role: "client",
    profile: "durable-v1",
    projectId: "project",
    origin: "https://console.example",
  },
  authorizeDocument: ({ request, documentId, binding, signal }) => {
    void request;
    void documentId;
    void binding;
    void signal;
    return false;
  },
  issueTicket: issuer,
});
broker.dispose();

// The embedding independently approves this exact installed instance and client binding.
declare const approveExtensionInstance: (request: {
  instanceId: string;
  projectId: string;
  origin: string;
  targetSessionId: string | undefined;
  signal: AbortSignal;
}) => Promise<boolean>;
const extensionBroker = createTrustedExtensionBroker({
  brokerOrigin: "http://127.0.0.1:43921",
  binding: {
    role: "client",
    profile: "durable-v1",
    projectId: "project",
    origin: "chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    targetSessionId: "independently-approved-runtime",
  },
  deadlineMs: 15000,
  maxConcurrent: 8,
  authorizeInstance: ({ request, instanceId, binding, signal }) => {
    const actualOrigin: string | undefined = request.headers.origin;
    if (actualOrigin !== binding.origin) return false;
    return approveExtensionInstance({
      instanceId,
      projectId: binding.projectId,
      origin: binding.origin,
      targetSessionId: binding.targetSessionId,
      signal,
    });
  },
  issueTicket: issuer,
});
// Connect middleware and disposal are both part of the returned public handle.
type ExtensionMiddleware = typeof extensionBroker.middleware;
declare const installMiddleware: (middleware: ExtensionMiddleware) => void;
installMiddleware(extensionBroker.middleware);
extensionBroker.dispose();

const frameworkOptions: DebugToolsPluginOptions = { framework: "vinext", sourceRoot: "../..", include: ["apps/web/app/**/*.tsx", "packages/ui/src/**/*.tsx"] };
void debugToolsPlugin(frameworkOptions);
