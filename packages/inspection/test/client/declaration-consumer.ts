import {
  type ClientLocalComponentsLease,
  type ClientLocalComponentsSnapshot,
  type ClientRuntimeAuthenticationOptions,
  type ClientRuntimeBinding,
  type ClientRuntimeTicketRequest,
  type ComponentAutomationTarget,
  type ComponentAutomationHandle,
  type DebugToolsInstance,
  getActiveDebugTools,
  getDancingaiNamespace,
  type DancingaiNamespace,
  type InstalledDebugToolsInstance,
  type InstallDebugToolsOptions,
  installDebugTools,
} from "@dancingai/inspection/client";

const binding: ClientRuntimeBinding = {
  role: "runtime",
  profile: "durable-v1",
  projectId: "project",
  reviewSessionId: "review",
  origin: "https://app.test",
};
const authentication: ClientRuntimeAuthenticationOptions = {
  binding,
  async acquireTicket(request: ClientRuntimeTicketRequest): Promise<unknown> {
    const signal: AbortSignal = request.signal;
    signal.throwIfAborted();
    return { binding: request.binding, ticket: "broker-result", issuedAt: 1, expiresAt: 2 };
  },
};
const options: InstallDebugToolsOptions = { appName: "display-name", authentication };
const instance: DebugToolsInstance = installDebugTools(options);
const session = instance.reconnect();
void session;
void instance.ready;
void instance.identityReady;
const active: DebugToolsInstance | undefined = getActiveDebugTools();
const namespace: DancingaiNamespace | undefined = getDancingaiNamespace(document.defaultView);
const published: InstalledDebugToolsInstance | undefined = window.dancingai?.runtime;
const components = published?.components;
void components?.list();
void components?.read({ componentId: "cmp_current" });
void components?.readState({ componentId: "cmp_current" });
void components?.discoverOperations({ name: "ProfileEditor" });
void components?.invokeOperation(
  { componentId: "cmp_current" },
  { name: "submit", source: "ref" },
  {
    initiator: "human",
    confirmed: true,
  },
);
if (namespace) namespace.hostExtension = { enabled: true };
// @ts-expect-error Invocations require an explicit initiator.
void components?.invokeOperation({ componentId: "cmp_current" }, "submit", { confirmed: true });
// @ts-expect-error Runtime is installation-owned; peers only extend other properties.
if (namespace) namespace.runtime = published;
const local: ClientLocalComponentsLease | undefined = active?.acquireLocalComponents(document);
const automation = active?.acquireComponentAutomation(document, { initiator: "human" });
interface AuthoredTarget extends ComponentAutomationTarget {}
const authored: AuthoredTarget = { name: "ProfileEditor" };
const authoredName: string = authored.name;
declare const retainedHandle: ComponentAutomationHandle;
const retainedName: string = retainedHandle.target.name;
void authoredName;
void retainedName;
if (automation) {
  const selected = automation.resolve({
    name: "ProfileEditor",
    key: "account-A",
    scope: { name: "AccountScene" },
  });
  if (selected.status === "resolved") {
    const name: string = selected.handle.target.name;
    void name;
    void automation.discover(selected.handle);
    void automation.observe(selected.handle);
    automation.withDomRoots(selected.handle, (root) => void root.getBoundingClientRect());
  }
  const exact = automation.resolve({ componentId: "cmp_current" });
  if (exact.status === "resolved") {
    const id: string = exact.handle.target.componentId;
    void id;
    void automation.observe(exact.handle);
  }
  automation.dispose();
}
if (local) {
  const snapshot: ClientLocalComponentsSnapshot = local.getSnapshot();
  const unsubscribe = local.subscribe(() => void local.getSnapshot());
  const record = snapshot.records[0];
  if (record) local.withComponentDomRoots(record.id, (root) => void root.getBoundingClientRect());
  void local.resolveComponentFromElement(document.body);
  // @ts-expect-error A local component lease never lends the shared producer.
  void local.producer;
  // @ts-expect-error Root list is a readonly copied observation.
  snapshot.records.push(record);
  unsubscribe();
  local.dispose();
}
instance.dispose();
// @ts-expect-error The browser facade never accepts a long-lived bearer credential.
const invalid: ClientRuntimeAuthenticationOptions = { binding, bearerToken: "forbidden" };
void invalid;

// Same-Document presentation is optional on older hosts and independent of input control.
declare const pageBridge: import("@dancingai/inspection/client").ClientPageHostBridge;
const ownedPresentation: import("@dancingai/inspection/client").ClientPageComponentPresentation | undefined =
  pageBridge.acquireComponentPresentation?.();
if (ownedPresentation) {
  void ownedPresentation.highlightComponent("cmp_current");
  ownedPresentation.dispose();
}
