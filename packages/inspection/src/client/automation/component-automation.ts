/** @aiPurpose Lend finite semantic reads and one-shot Core operations from the original Client. */
import type { ComponentDebugBus } from "../../runtime/core/index.js";
import type { ClientLocalComponentsLease } from "../identity/local-component-contract.js";
import type {
  ClientComponentAutomationLease,
  ComponentAutomationAuthority,
  ComponentAutomationHandle,
  ComponentAutomationOperation,
  ComponentAutomationResolution,
  ComponentAutomationTargetInput,
  ComponentAutomationUnavailable,
} from "./component-automation-contract.js";
import { copyTarget, matchTarget } from "./component-target.js";

type Services = Pick<
  ComponentDebugBus,
  "getComponentState" | "getComponentOperations" | "invokeComponentOperation"
>;
type HandleBinding = { componentId: string; revision: number; href: string };
type AnyHandle = ComponentAutomationHandle<ComponentAutomationTargetInput>;

/** @aiPurpose Bind one explicit borrower to original services. @aiUsage Only Client installation calls this factory; disposal releases this borrow, never shared providers. */
export function createComponentAutomationLease(
  local: ClientLocalComponentsLease,
  bus: Services,
  authority: ComponentAutomationAuthority,
  onDispose: () => void,
  isDocumentCurrent: () => boolean = () => true,
): ClientComponentAutomationLease {
  const initiator = authority.initiator;
  let disposed = false;
  const handles = new WeakMap<AnyHandle, HandleBinding>();
  const grants = new WeakMap<
    ComponentAutomationOperation,
    { handle: AnyHandle; operationId: string; revision: string; used: boolean }
  >();
  const active = new Set<AbortController>();
  const href = () => local.document.location?.href ?? "";
  const originalHref = href();
  const unsubscribe = local.subscribe(() => {
    for (const controller of active) controller.abort();
    if (local.getSnapshot().status === "revoked") dispose();
  });

  function unavailable(handle?: AnyHandle): ComponentAutomationUnavailable | undefined {
    if (disposed || local.getSnapshot().status === "revoked")
      return { status: "revoked", reason: "lease-revoked" };
    if (!isDocumentCurrent() || href() !== originalHref) {
      dispose();
      return { status: "revoked", reason: "document-location-changed" };
    }
    if (!handle) return;
    const binding = handles.get(handle);
    const snapshot = local.getSnapshot();
    if (
      !binding ||
      snapshot.status !== "ready" ||
      snapshot.revision !== binding.revision ||
      href() !== binding.href
    )
      return { status: "stale", reason: "capture-or-handle-changed" };
  }

  const lease: ClientComponentAutomationLease = {
    document: local.document,
    resolve(target) {
      const ended = unavailable();
      if (ended) return ended;
      let copied: typeof target;
      try {
        copied = copyTarget(target);
      } catch {
        return { status: "unsupported", reason: "invalid-target" };
      }
      const snapshot = local.getSnapshot();
      if (snapshot.status === "pending")
        return { status: "pending", reason: "index-not-ready", matches: [] };
      if (
        snapshot.status !== "ready" ||
        snapshot.definitionGeneration === undefined ||
        snapshot.indexGeneration === undefined
      )
        return { status: "unsupported", reason: "identity-unavailable" };
      const match = matchTarget(snapshot.records, copied);
      if (match.status !== "matched") return match;
      const handle: ComponentAutomationHandle<typeof target> = Object.freeze({
        component: match.component,
        target: copied,
        definitionGeneration: snapshot.definitionGeneration,
        indexGeneration: snapshot.indexGeneration,
      });
      handles.set(handle, {
        componentId: match.component.id,
        revision: snapshot.revision,
        href: href(),
      });
      return { status: "resolved", handle };
    },
    waitFor(target, options) {
      if (
        !Number.isFinite(options.timeoutMs) ||
        options.timeoutMs < 0 ||
        options.timeoutMs > 60_000
      )
        return Promise.resolve({ status: "unsupported", reason: "timeout-must-be-0-to-60000ms" });
      let copied: typeof target;
      try {
        copied = copyTarget(target);
      } catch {
        return Promise.resolve({ status: "unsupported", reason: "invalid-target" });
      }
      return new Promise((resolve) => {
        let finished = false;
        let off = () => {};
        let timer: ReturnType<typeof setTimeout> | undefined;
        const finish = (result: ComponentAutomationResolution<typeof target>) => {
          if (finished) return;
          finished = true;
          off();
          clearTimeout(timer);
          options.signal?.removeEventListener("abort", cancel);
          resolve(result);
        };
        const cancel = () => finish({ status: "cancelled", reason: "query-aborted" });
        const check = () => {
          const result = lease.resolve(copied);
          if (result.status !== "not-found" && result.status !== "pending") finish(result);
        };
        off = local.subscribe(check);
        timer = setTimeout(() => finish(lease.resolve(copied)), options.timeoutMs);
        options.signal?.addEventListener("abort", cancel, { once: true });
        if (options.signal?.aborted) cancel();
        else check();
      });
    },
    async discover(handle) {
      const ended = unavailable(handle);
      if (ended) return ended;
      const result = await bus.getComponentOperations(handles.get(handle)!.componentId);
      const changed = unavailable(handle);
      if (changed) return changed;
      if (result.status !== "found") return { status: "unavailable", result };
      return {
        status: "discovered",
        result,
        operations: result.operations.map((descriptor) => {
          const operation = Object.freeze({ descriptor, discoveryRevision: result.revision });
          grants.set(operation, {
            handle,
            operationId: descriptor.id,
            revision: result.revision,
            used: false,
          });
          return operation;
        }),
      };
    },
    async observe(handle) {
      const ended = unavailable(handle);
      if (ended) return ended;
      const result = await bus.getComponentState(handles.get(handle)!.componentId);
      const changed = unavailable(handle);
      return changed ?? { status: "observed", result, sampledAt: Date.now() };
    },
    withDomRoots(handle, visit) {
      const ended = unavailable(handle);
      return ended ?? local.withComponentDomRoots(handles.get(handle)!.componentId, visit);
    },
    async invoke(operation, options = {}) {
      const grant = grants.get(operation);
      if (!grant) return { status: "stale", reason: "foreign-operation" };
      if (grant.used) return { status: "used", reason: "operation-already-attempted-no-replay" };
      const ended = unavailable(grant.handle);
      if (ended) return ended;
      grant.used = true;
      const controller = new AbortController();
      const cancel = () => controller.abort();
      active.add(controller);
      options.signal?.addEventListener("abort", cancel, { once: true });
      if (options.signal?.aborted) cancel();
      try {
        const result = await bus.invokeComponentOperation({
          componentId: handles.get(grant.handle)!.componentId,
          operationId: grant.operationId,
          discoveryRevision: grant.revision,
          initiator,
          ...(options.args === undefined ? {} : { args: options.args }),
          ...(options.confirmed === undefined ? {} : { confirmed: options.confirmed }),
          signal: controller.signal,
        });
        return { status: "completed", result, current: !unavailable(grant.handle) };
      } catch {
        return { status: "unknown", reason: "invocation-reply-unavailable-no-replay" };
      } finally {
        active.delete(controller);
        options.signal?.removeEventListener("abort", cancel);
      }
    },
    dispose,
  };

  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const controller of active) controller.abort();
    unsubscribe();
    local.dispose();
    onDispose();
  }
  return lease;
}
