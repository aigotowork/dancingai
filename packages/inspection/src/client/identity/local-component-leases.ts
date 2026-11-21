/** Borrow the existing identity capture without giving away its provider lease. */
import type { ReactAssociationPort } from "../../runtime/react/index.js";
import type {
  ClientLocalComponentsLease,
  ClientLocalComponentsSnapshot,
} from "./local-component-contract.js";

type AssociationFailure = Exclude<
  ReturnType<ReactAssociationPort["withComponentDomRoots"]>,
  { status: "ok" }
>;
type Snapshot = Omit<ClientLocalComponentsSnapshot, "revision">;
const capability = "component-association" as const;

export function createLocalComponentLeases(
  document: Document | undefined,
  read: () => Snapshot,
  association: () => ReactAssociationPort | undefined,
) {
  let disposed = false;
  const borrowers = new Set<{ invalidate(): void; revoke(): void }>();

  return {
    acquire(requested: Document): ClientLocalComponentsLease | undefined {
      if (disposed || document === undefined || requested !== document) return undefined;
      const originalDocument = document;
      let revoked: "lease-released" | "producer-disposed" | undefined;
      let revision = 0;
      const listeners = new Set<() => void>();
      const notify = () => {
        revision += 1;
        const state = revoked;
        for (const listener of [...listeners]) {
          if (revoked !== state) break;
          try {
            listener();
          } catch {
            /* Observation cannot interrupt Client capture or cleanup. */
          }
        }
      };
      const revoke = (reason: NonNullable<typeof revoked>) => {
        if (revoked) return;
        revoked = reason;
        borrowers.delete(borrower);
        notify();
        listeners.clear();
      };
      const borrower = {
        invalidate: () => {
          if (!revoked) notify();
        },
        revoke: () => revoke("producer-disposed"),
      };
      borrowers.add(borrower);
      const terminal = (): AssociationFailure | undefined =>
        revoked === "lease-released"
          ? { capability, status: "released", reason: revoked }
          : revoked
            ? { capability, status: "disposed", reason: revoked }
            : undefined;
      const execute = <T>(operation: (port: ReactAssociationPort) => T): T | AssociationFailure => {
        const ended = terminal();
        if (ended) return ended;
        if (read().status !== "ready")
          return { capability, status: "unavailable", reason: "index-not-ready" };
        const port = association();
        if (!port) return { capability, status: "unavailable", reason: "index-not-ready" };
        const originalRevision = revision;
        const result = operation(port);
        const withdrawn = terminal();
        if (withdrawn) return withdrawn;
        if (revision !== originalRevision)
          return { capability, status: "stale", reason: "association-invalidated" };
        return result;
      };
      return {
        document: originalDocument,
        getSnapshot() {
          const value = read();
          return structuredClone(
            revoked
              ? {
                  status: "revoked" as const,
                  identityStatus: value.identityStatus,
                  revision,
                  records: [],
                }
              : { ...value, revision },
          );
        },
        subscribe(listener) {
          if (!revoked) listeners.add(listener);
          return () => {
            listeners.delete(listener);
          };
        },
        resolveComponentFromElement(element) {
          return execute((port) => {
            if (element?.ownerDocument !== originalDocument)
              return {
                capability,
                status: "not-found" as const,
                reason: "component-not-found" as const,
              };
            return structuredClone(port.resolveComponentFromElement(element));
          });
        },
        withComponentDomRoots(componentId, visit) {
          return execute((port) => {
            const originalRevision = revision;
            let foreign = false;
            const result = port.withComponentDomRoots(componentId, (root) => {
              if (revoked || revision !== originalRevision)
                throw new Error("Component borrow invalidated");
              if (root.ownerDocument !== originalDocument) {
                foreign = true;
                return;
              }
              visit(root);
            });
            return foreign
              ? {
                  capability,
                  status: "unavailable" as const,
                  reason: "portal-root-unsupported" as const,
                }
              : result;
          });
        },
        dispose: () => revoke("lease-released"),
      };
    },
    invalidate() {
      if (!disposed) for (const borrower of [...borrowers]) borrower.invalidate();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const borrower of [...borrowers]) borrower.revoke();
      borrowers.clear();
    },
  };
}
