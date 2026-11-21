import { ServerServiceError } from "../domain/service-failure.js";
import type { CredentialRecord, ProjectPermission } from "../domain/service-model.js";
import type { ServiceClock, ServiceCrypto } from "../infrastructure/service-crypto.js";
import type { ServerRepositories, ServiceTransaction } from "../storage/repository-ports.js";
import type { AuthorityInvalidation, ServiceContext, ServiceRequestOptions } from "./contracts.js";

interface ContextGrant {
  /** Set only at trusted authentication sites; never copied from public context fields. */
  provenance: "operator" | "bearer" | "ticket";
  projectId?: string;
  credentialId?: string;
  revision?: number;
  permissions?: readonly ProjectPermission[];
  reviewSessionId?: string;
  targetSessionId?: string;
  role?: "runtime" | "client";
  profile?: import("@dancingai/inspection-contracts/protocol").SaasProfile;
  deadline: number;
  signal?: AbortSignal;
}
/** Context identity is process-local and cannot be reconstructed from caller JSON. */
export class ContextAuthority {
  readonly #issued = new WeakMap<ServiceContext, ContextGrant>();
  #open = false;
  readonly listeners = new Set<(change: AuthorityInvalidation) => void>();
  invalidate(change: AuthorityInvalidation): void {
    for (const listener of this.listeners) {
      try {
        listener(change);
      } catch {
        /* Subscriber cannot roll back a committed mutation. */
      }
    }
  }
  constructor(
    readonly repositories: ServerRepositories,
    readonly crypto: ServiceCrypto,
    readonly clock: ServiceClock,
    private readonly operatorDigest: string,
  ) {}
  setOpen(open: boolean): void {
    this.#open = open;
  }
  operator(secret: string, options: ServiceRequestOptions = {}): ServiceContext {
    if (!this.#open || !this.crypto.equal(this.crypto.digest(secret), this.operatorDigest))
      throw new ServerServiceError("unauthenticated");
    return this.issue("operator", { provenance: "operator" }, options);
  }
  issue(
    principalId: string,
    grant: Omit<ContextGrant, "deadline" | "signal">,
    options: ServiceRequestOptions = {},
    deadline?: number,
  ): ServiceContext {
    const requestId = options.requestId ?? this.crypto.id();
    if (!requestId || requestId.length > 256) throw new ServerServiceError("invalid-input");
    const context = Object.freeze({
      principalId,
      requestId,
      ...(grant.projectId === undefined ? {} : { projectId: grant.projectId }),
    });
    this.#issued.set(context, {
      ...grant,
      deadline: deadline ?? this.clock.now() + this.repositories.limits.contextLifetimeMs,
      ...(options.signal === undefined ? {} : { signal: options.signal }),
    });
    return context;
  }
  grant(context: ServiceContext): ContextGrant {
    const grant = this.#issued.get(context);
    if (!this.#open || !grant) throw new ServerServiceError("unauthenticated");
    if (grant.signal?.aborted) throw new ServerServiceError("cancelled");
    if (grant.deadline <= this.clock.now()) throw new ServerServiceError("expired");
    return grant;
  }
  assertOperator(context: ServiceContext): void {
    if (this.grant(context).provenance !== "operator") throw new ServerServiceError("forbidden");
  }
  async authorize(
    context: ServiceContext,
    tx: ServiceTransaction,
    permission: ProjectPermission | undefined,
    allowDisabled = false,
  ): Promise<void> {
    const grant = this.grant(context);
    const scope = grant.projectId;
    if (!scope) throw new ServerServiceError("not-found");
    const project = await tx.get("projects", scope, scope);
    if (!project) throw new ServerServiceError("not-found");
    if (project.status !== "active" && !(allowDisabled && grant.provenance === "operator"))
      throw new ServerServiceError("forbidden");
    if (grant.provenance !== "operator") {
      const credential = await tx.get("credentials", scope, grant.credentialId ?? "");
      this.checkCredential(credential, grant.revision);
      if (
        permission !== undefined &&
        (!credential?.permissions.includes(permission) ||
          (grant.permissions && !grant.permissions.includes(permission)))
      )
        throw new ServerServiceError("forbidden");
    }
    this.grant(context);
  }
  checkCredential(
    credential: CredentialRecord | undefined,
    revision?: number,
  ): asserts credential is CredentialRecord {
    if (
      !credential ||
      credential.revokedAt !== undefined ||
      credential.expiresAt <= this.clock.now() ||
      (revision !== undefined && credential.revision !== revision)
    )
      throw new ServerServiceError("unauthenticated");
  }
  project(context: ServiceContext): string {
    const scope = this.grant(context).projectId;
    if (!scope) throw new ServerServiceError("not-found");
    return scope;
  }
}
