import { isSaasBinding, isSaasOrigin, type SaasBinding } from "@dancingai/inspection-contracts/protocol";
import { ServerServiceError } from "../domain/service-failure.js";
import {
  CREDENTIAL_PRESETS,
  type CredentialPreset,
  type CredentialRecord,
  PROJECT_PERMISSIONS,
  type ProjectPermission,
} from "../domain/service-model.js";
import type { ServiceTransaction } from "../storage/repository-ports.js";
import type { ContextAuthority } from "./context.js";
import type {
  CredentialView,
  IssuedCredential,
  ServerServiceFoundation,
  ServiceContext,
  ServiceRequestOptions,
} from "./contracts.js";
import { activity, mutation, review, textId, transaction } from "./service-operations.js";

export function credentialView(record: CredentialRecord): CredentialView {
  return {
    id: record.id,
    projectId: record.projectId,
    createdAt: record.createdAt,
    principalId: record.principalId,
    label: record.label,
    preset: record.preset,
    issuanceId: record.issuanceId,
    nativeClient: record.nativeClient,
    permissions: [...record.permissions],
    revision: record.revision,
    expiresAt: record.expiresAt,
    ...(record.revokedAt === undefined ? {} : { revokedAt: record.revokedAt }),
  };
}
/** Expired mutation results remain identity tombstones; issuance IDs cannot create new secrets. */
async function reserveIssuance(
  tx: ServiceTransaction,
  projectId: string,
  issuanceId: string,
): Promise<void> {
  for (const record of await tx.list("mutations", projectId)) {
    const value = record.result;
    if (
      value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      value.issuanceId === issuanceId
    )
      throw new ServerServiceError("conflict", "Issuance identity already used");
  }
}
function encodeToken(projectId: string, id: string, secret: string): string {
  return Buffer.from(JSON.stringify([projectId, id, secret])).toString("base64url");
}
function decodeToken(token: string): [string, string] {
  try {
    if (typeof token !== "string" || token.length > 2048 || !/^[A-Za-z0-9_-]+$/.test(token))
      throw new Error();
    const tuple: unknown = JSON.parse(Buffer.from(token, "base64url").toString());
    if (
      !Array.isArray(tuple) ||
      tuple.length !== 3 ||
      tuple.some((value) => typeof value !== "string" || !value || value.length > 256)
    )
      throw new Error();
    return [tuple[0], tuple[1]] as [string, string];
  } catch {
    throw new ServerServiceError("unauthenticated");
  }
}
export function createAuthService(authority: ContextAuthority) {
  const authenticate = async (
    token: string,
    options: ServiceRequestOptions = {},
  ): Promise<ServiceContext> => {
    const [projectId, id] = decodeToken(token);
    return authority.repositories.read(projectId, async (tx) => {
      const credential = await tx.get("credentials", projectId, id);
      authority.checkCredential(credential);
      if (!authority.crypto.equal(credential.digest, authority.crypto.digest(token)))
        throw new ServerServiceError("unauthenticated");
      const context = authority.issue(
        credential.principalId,
        { provenance: "bearer", projectId, credentialId: id, revision: credential.revision },
        options,
      );
      const project = await tx.get("projects", projectId, projectId);
      if (!project || project.status !== "active") throw new ServerServiceError("forbidden");
      return context;
    });
  };
  const service: ServerServiceFoundation["auth"] = {
    async check(context, permission, runtimeSessionId) {
      const grant = authority.grant(context);
      if (!grant.projectId) {
        authority.assertOperator(context);
        return;
      }
      const projectId = grant.projectId;
      await authority.repositories.read(projectId, async (tx) => {
        await authority.authorize(
          context,
          tx,
          permission ?? (grant.role === "runtime" ? "runtime:attach" : undefined),
          grant.provenance === "operator",
        );
        if (grant.reviewSessionId)
          await review(tx, projectId, grant.reviewSessionId, authority.clock.now(), true);
        if (runtimeSessionId !== undefined) {
          if (grant.targetSessionId !== undefined && grant.targetSessionId !== runtimeSessionId)
            throw new ServerServiceError("not-found");
          const binding = await tx.get("bindings", projectId, runtimeSessionId);
          if (
            !binding ||
            (grant.reviewSessionId !== undefined &&
              binding.reviewSessionId !== grant.reviewSessionId)
          )
            throw new ServerServiceError("not-found");
          if (grant.profile === "durable-v1" && !binding.reviewSessionId)
            throw new ServerServiceError("not-found");
          if (binding.reviewSessionId)
            await review(tx, projectId, binding.reviewSessionId, authority.clock.now(), true);
        }
        authority.grant(context);
      });
    },
    matches(context, change) {
      try {
        const grant = authority.grant(context);
        return (
          grant.projectId === change.projectId &&
          (change.credentialId === undefined || change.credentialId === grant.credentialId) &&
          (change.reviewSessionId === undefined || change.reviewSessionId === grant.reviewSessionId)
        );
      } catch {
        return true;
      }
    },
    lookupCredentialIssuance: (context, issuanceId) =>
      transaction(
        authority,
        context,
        "project:admin",
        async (tx) => {
          textId(issuanceId);
          const result = (await tx.list("mutations", authority.project(context))).find(
            (record) =>
              record.expiresAt > authority.clock.now() &&
              record.result &&
              typeof record.result === "object" &&
              !Array.isArray(record.result) &&
              record.result.issuanceId === issuanceId,
          );
          if (!result) throw new ServerServiceError("not-found");
          return credentialView(result.result as unknown as CredentialRecord);
        },
        false,
      ),
    getCredential: (context, credentialId) =>
      transaction(
        authority,
        context,
        "project:admin",
        async (tx) => {
          const credential = await tx.get(
            "credentials",
            authority.project(context),
            textId(credentialId),
          );
          if (!credential) throw new ServerServiceError("not-found");
          return credentialView(credential);
        },
        false,
      ),
    listCredentials: (context) =>
      transaction(
        authority,
        context,
        "project:admin",
        async (tx) =>
          (await tx.list("credentials", authority.project(context))).map(credentialView),
        false,
      ),
    createCredential: (context, input) =>
      transaction(authority, context, "project:admin", async (tx) => {
        textId(input.principalId);
        textId(input.issuanceId);
        const preset =
          input.preset ??
          (input.permissions
            ? (Object.keys(CREDENTIAL_PRESETS) as CredentialPreset[]).find(
                (name) =>
                  CREDENTIAL_PRESETS[name].length === input.permissions?.length &&
                  CREDENTIAL_PRESETS[name].every((permission) =>
                    input.permissions?.includes(permission),
                  ),
              )
            : "viewer");
        if (!preset || !Object.hasOwn(CREDENTIAL_PRESETS, preset))
          throw new ServerServiceError("invalid-input", "Use a defined credential preset");
        const permissions = input.permissions ?? [...CREDENTIAL_PRESETS[preset]];
        if (
          !Array.isArray(permissions) ||
          permissions.length === 0 ||
          permissions.length > PROJECT_PERMISSIONS.length ||
          permissions.length !== CREDENTIAL_PRESETS[preset].length ||
          CREDENTIAL_PRESETS[preset].some((permission) => !permissions.includes(permission)) ||
          permissions.some((permission) => !PROJECT_PERMISSIONS.includes(permission))
        )
          throw new ServerServiceError("invalid-input");
        const grant = authority.grant(context);
        if (grant.provenance !== "operator") {
          const caller = await tx.get(
            "credentials",
            authority.project(context),
            grant.credentialId ?? "",
          );
          if (permissions.some((permission) => !caller?.permissions.includes(permission)))
            throw new ServerServiceError("forbidden");
        }
        let token: string | undefined;
        const view = await mutation(
          authority,
          tx,
          context,
          "credential-create",
          "new",
          input.issuanceId,
          input,
          async () => {
            const projectId = authority.project(context);
            await reserveIssuance(tx, projectId, input.issuanceId);
            const id = authority.crypto.id();
            token = encodeToken(projectId, id, authority.crypto.secret());
            const now = authority.clock.now();
            const expiresAt =
              input.expiresAt ?? now + authority.repositories.limits.credentialLifetimeMs;
            if (
              !Number.isSafeInteger(expiresAt) ||
              expiresAt <= now ||
              expiresAt > now + authority.repositories.limits.credentialLifetimeMs
            )
              throw new ServerServiceError("invalid-input");
            const record: CredentialRecord = {
              id,
              projectId,
              issuanceId: input.issuanceId,
              nativeClient: input.nativeClient === true,
              principalId: input.principalId,
              label: textId(input.label ?? input.principalId),
              preset,
              permissions: [...new Set(permissions)],
              digest: authority.crypto.digest(token),
              revision: 1,
              createdAt: now,
              expiresAt,
            };
            await tx.put("credentials", record);
            await activity(tx, authority, context, "credential-created");
            return credentialView(record);
          },
        );
        return secretResult(view, token);
      }),
    async rotateCredential(context, id, expectedRevision, issuanceId) {
      const projectId = authority.project(context);
      return authority.repositories.transaction(projectId, async (tx) => {
        await authority.authorize(context, tx, "project:admin");
        let token: string | undefined;
        const result = await mutation(
          authority,
          tx,
          context,
          "credential-rotate",
          id,
          issuanceId,
          { id, expectedRevision },
          async () => {
            await reserveIssuance(tx, projectId, textId(issuanceId));
            const credential = await tx.get("credentials", projectId, textId(id));
            if (!credential) throw new ServerServiceError("not-found");
            if (credential.revision !== expectedRevision || credential.revokedAt !== undefined)
              throw new ServerServiceError("conflict");
            token = encodeToken(projectId, id, authority.crypto.secret());
            const next = {
              ...credential,
              issuanceId,
              revision: credential.revision + 1,
              digest: authority.crypto.digest(token),
              expiresAt: authority.clock.now() + authority.repositories.limits.credentialLifetimeMs,
            };
            await tx.put("credentials", next);
            await activity(tx, authority, context, "credential-rotated");
            return credentialView(next);
          },
        );
        authority.grant(context);
        return secretResult(result, token);
      });
    },
    async revokeCredential(context, id, expectedRevision, mutationId) {
      const projectId = authority.project(context);
      return authority.repositories.transaction(projectId, async (tx) => {
        await authority.authorize(context, tx, "project:admin");
        const revoke = async () => {
          const credential = await tx.get("credentials", projectId, textId(id));
          if (!credential) throw new ServerServiceError("not-found");
          if (credential.revokedAt !== undefined && credential.revision === expectedRevision + 1)
            return credentialView(credential);
          if (credential.revision !== expectedRevision) throw new ServerServiceError("conflict");
          const next = {
            ...credential,
            revision: credential.revision + 1,
            revokedAt: authority.clock.now(),
          };
          await tx.put("credentials", next);
          await activity(tx, authority, context, "credential-revoked");
          authority.grant(context);
          return credentialView(next);
        };
        if (mutationId === undefined) return revoke();
        const result = await mutation(
          authority,
          tx,
          context,
          "credential-revoke",
          id,
          mutationId,
          { id, expectedRevision },
          async () => ({ credential: await revoke() }),
        );
        return result.credential;
      });
    },
    issueTicket: (context, input) =>
      transaction(
        authority,
        context,
        input.role === "runtime" ? "runtime:attach" : "history:read",
        async (tx) => {
          const grant = authority.grant(context);
          const projectId = authority.project(context);
          if (grant.provenance !== "bearer" || !grant.credentialId)
            throw new ServerServiceError(
              "forbidden",
              "Tickets require direct bearer authentication",
            );
          const credential = await tx.get("credentials", projectId, grant.credentialId);
          authority.checkCredential(credential, grant.revision);
          if (input.role !== "runtime" && input.role !== "client")
            throw new ServerServiceError("invalid-input");
          const project = await tx.get("projects", projectId, projectId);
          if (
            input.origin === null
              ? !(credential.nativeClient && input.role === "client")
              : !project?.allowedOrigins.includes(input.origin)
          )
            throw new ServerServiceError("forbidden");
          const binding = { ...input, profile: input.profile ?? "durable-v1", projectId };
          if (!isSaasBinding(binding)) throw new ServerServiceError("invalid-input");
          if (input.reviewSessionId !== undefined)
            await review(tx, projectId, input.reviewSessionId, authority.clock.now(), true);
          if (input.targetSessionId !== undefined) {
            const target = await tx.get("bindings", projectId, input.targetSessionId);
            if (!target || (binding.profile === "durable-v1" && !target.reviewSessionId))
              throw new ServerServiceError("not-found");
            if (target.reviewSessionId)
              await review(tx, projectId, target.reviewSessionId, authority.clock.now(), true);
          }
          const id = authority.crypto.id();
          const ticket = encodeToken(projectId, id, authority.crypto.secret());
          const now = authority.clock.now();
          const expiresAt = now + 30000;
          if (credential.expiresAt < expiresAt) throw new ServerServiceError("expired");
          const permissions: ProjectPermission[] =
            input.role === "runtime"
              ? ["runtime:attach"]
              : credential.permissions.filter((permission) => permission !== "runtime:attach");
          await tx.put("tickets", {
            id,
            projectId,
            profile: binding.profile,
            ...(input.targetSessionId === undefined
              ? {}
              : { targetSessionId: input.targetSessionId }),
            digest: authority.crypto.digest(ticket),
            credentialId: credential.id,
            credentialRevision: credential.revision,
            role: input.role,
            origin: input.origin,
            permissions,
            createdAt: now,
            expiresAt,
            ...(input.reviewSessionId === undefined
              ? {}
              : { reviewSessionId: input.reviewSessionId }),
          });
          return {
            binding: binding as SaasBinding,
            issuedAt: now,
            ticket,
            projectId,
            role: input.role,
            expiresAt,
            ...(input.reviewSessionId === undefined
              ? {}
              : { reviewSessionId: input.reviewSessionId }),
          };
        },
      ),
    async redeemTicket(token, role, origin, options = {}) {
      const profile = options.profile ?? "durable-v1";
      const lifetime =
        options.connectionLifetimeMs ?? authority.repositories.limits.contextLifetimeMs;
      if (
        (profile !== "durable-v1" && profile !== "authenticated-v1") ||
        !Number.isSafeInteger(lifetime) ||
        lifetime < 1 ||
        lifetime > 86400000
      )
        throw new ServerServiceError("invalid-input");
      const [projectId, id] = decodeToken(token);
      if (options.projectId !== undefined && options.projectId !== projectId) throw new ServerServiceError('forbidden');
      return authority.repositories.transaction(projectId, async (tx) => {
        const ticket = await tx.get("tickets", projectId, id);
        const now = authority.clock.now();
        if (
          !ticket ||
          !authority.crypto.equal(ticket.digest, authority.crypto.digest(token)) ||
          ticket.consumedAt !== undefined ||
          ticket.expiresAt <= now ||
          ticket.role !== role ||
          ticket.origin !== origin ||
          ticket.profile !== profile
        )
          throw new ServerServiceError("unauthenticated");
        const credential = await tx.get("credentials", projectId, ticket.credentialId);
        authority.checkCredential(credential, ticket.credentialRevision);
        const project = await tx.get("projects", projectId, projectId);
        if (
          origin === null
            ? role !== "client" || !credential.nativeClient
            : !isSaasOrigin(origin, role) || !project?.allowedOrigins.includes(origin)
        )
          throw new ServerServiceError("unauthenticated");
        const expiresAt = Math.min(now + lifetime, credential.expiresAt);
        const context = authority.issue(
          credential.principalId,
          {
            provenance: "ticket",
            role,
            profile,
            ...(ticket.targetSessionId === undefined
              ? {}
              : { targetSessionId: ticket.targetSessionId }),
            projectId,
            credentialId: credential.id,
            revision: credential.revision,
            permissions: ticket.permissions,
            ...(ticket.reviewSessionId === undefined
              ? {}
              : { reviewSessionId: ticket.reviewSessionId }),
          },
          options.signal ? { signal: options.signal } : {},
          expiresAt,
        );
        await authority.authorize(
          context,
          tx,
          role === "runtime" ? "runtime:attach" : "history:read",
        );
        if (ticket.reviewSessionId) await review(tx, projectId, ticket.reviewSessionId, now, true);
        await tx.put("tickets", { ...ticket, consumedAt: now });
        const binding = {
          profile,
          projectId,
          role,
          origin,
          ...(ticket.reviewSessionId === undefined
            ? {}
            : { reviewSessionId: ticket.reviewSessionId }),
          ...(ticket.targetSessionId === undefined
            ? {}
            : { targetSessionId: ticket.targetSessionId }),
        };
        if (!isSaasBinding(binding)) throw new ServerServiceError("unauthenticated");
        return {
          binding,
          authenticatedAt: now,
          expiresAt,
          context,
          role,
          ...(ticket.reviewSessionId === undefined
            ? {}
            : { reviewSessionId: ticket.reviewSessionId }),
        };
      });
    },
  };
  return { authenticate, service };
}
function secretResult(credential: CredentialView, token: string | undefined): IssuedCredential {
  return token === undefined
    ? { status: "replayed", credential }
    : { status: "issued", credential, token };
}
