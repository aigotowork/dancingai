import {PROTOCOL_VERSION, RPC_METHODS, SAAS_CLIENT_METHODS} from "../transport/catalog.js";
import {checkIssueAssetLocatorConstraints, checkPersistedIssueAssetConstraints} from "../service/assets.js";
import {checkDurableReviewSessionConstraints, checkProjectCredentialConstraints, checkSaasProjectConstraints} from "../service/management.js";
import {checkAuthenticateParamsConstraints, checkSaasProfileConstraints, checkSaasBindingConstraints} from "../service/auth.js";
/** Native wire value schemas; public declarations infer their values from these definitions. */
import {z} from "zod";
import {ConnectionRoleSchema, RuntimeSessionSchema} from "./transport.js";

export const SaasProfileSchema = z.union([z.literal("authenticated-v1"), z.literal("durable-v1")]).refine((value: unknown): boolean => checkSaasProfileConstraints(value));

export const SaasBindingSchema = z.union([z.object({"profile": SaasProfileSchema, "projectId": z.string(), "origin": z.union([z.null(), z.string()]), "role": z.literal("client"), "targetSessionId": z.string().optional()}).strict(), z.object({"profile": z.literal("durable-v1"), "projectId": z.string(), "origin": z.union([z.null(), z.string()]), "role": z.literal("runtime"), "reviewSessionId": z.string()}).strict(), z.object({"profile": z.literal("authenticated-v1"), "projectId": z.string(), "origin": z.union([z.null(), z.string()]), "role": z.literal("runtime"), "reviewSessionId": z.string().optional()}).strict()]).refine((value: unknown): boolean => checkSaasBindingConstraints(value));

export const ConnectionTicketResultSchema = z.object({"binding": SaasBindingSchema, "ticket": z.string(), "issuedAt": z.number(), "expiresAt": z.number()}).strict();

export const AuthenticateParamsSchema = z.object({"protocolVersion": z.literal(PROTOCOL_VERSION), "profile": SaasProfileSchema, "role": ConnectionRoleSchema, "ticket": z.string()}).strict().refine((value: unknown): boolean => checkAuthenticateParamsConstraints(value));

export const AuthenticateResultSchema = z.object({"binding": SaasBindingSchema, "authenticatedAt": z.number(), "expiresAt": z.number(), "methods": z.array(z.enum([...SAAS_CLIENT_METHODS, RPC_METHODS.issueConnectionTicket, RPC_METHODS.authenticate, RPC_METHODS.registerAuthenticatedRuntime]))}).strict();

export const AuthenticatedRuntimeSessionSchema = z.object({"binding": z.union([z.object({"profile": z.literal("durable-v1"), "projectId": z.string(), "origin": z.union([z.null(), z.string()]), "role": z.literal("runtime"), "reviewSessionId": z.string()}).strict(), z.object({"profile": z.literal("authenticated-v1"), "projectId": z.string(), "origin": z.union([z.null(), z.string()]), "role": z.literal("runtime"), "reviewSessionId": z.string().optional()}).strict()]), "session": RuntimeSessionSchema}).strict();

export const CreateProjectParamsSchema = z.object({"name": z.string(), "allowedOrigins": z.array(z.string()), "mutationId": z.string()}).strict();

export const SaasProjectSchema = z.object({"projectId": z.string(), "name": z.string(), "status": z.union([z.literal("disabled"), z.literal("active")]), "revision": z.number(), "allowedOrigins": z.array(z.string()), "createdAt": z.number()}).strict().refine((value: unknown): boolean => checkSaasProjectConstraints(value));

export const SaasProjectSelectorSchema = z.object({"projectId": z.string()}).strict();

export const SetProjectStatusParamsSchema = z.object({"status": z.union([z.literal("disabled"), z.literal("active")]), "projectId": z.string(), "expectedRevision": z.number(), "mutationId": z.string()}).strict();

export const ProjectCredentialPresetSchema = z.union([z.literal("runtime"), z.literal("viewer"), z.literal("editor"), z.literal("admin")]);

export const ProjectCredentialSchema = z.object({"projectId": z.string(), "credentialId": z.string(), "issuanceId": z.string(), "nativeClient": z.boolean(), "label": z.string(), "preset": ProjectCredentialPresetSchema, "revision": z.number(), "status": z.union([z.literal("active"), z.literal("revoked")]), "createdAt": z.number(), "expiresAt": z.number().optional(), "revokedAt": z.number().optional()}).strict().refine((value: unknown): boolean => checkProjectCredentialConstraints(value));

export const CreateProjectCredentialParamsSchema = z.object({"issuanceId": z.string(), "nativeClient": z.boolean(), "label": z.string(), "preset": ProjectCredentialPresetSchema, "expiresAt": z.number().optional(), "projectId": z.string()}).strict();

export const CredentialSecretResultSchema = z.union([z.object({"issuanceId": z.string(), "credential": ProjectCredentialSchema, "status": z.literal("issued"), "secret": z.string()}).strict(), z.object({"issuanceId": z.string(), "credential": ProjectCredentialSchema, "status": z.literal("replayed")}).strict()]);

export const RotateProjectCredentialParamsSchema = z.object({"credentialId": z.string(), "expectedRevision": z.number(), "issuanceId": z.string(), "projectId": z.string()}).strict();

export const ChangeProjectCredentialParamsSchema = z.object({"credentialId": z.string(), "projectId": z.string(), "expectedRevision": z.number(), "mutationId": z.string()}).strict();

export const CreateReviewSessionParamsSchema = z.object({"label": z.string(), "expiresAt": z.number().optional(), "projectId": z.string(), "mutationId": z.string()}).strict();

export const DurableReviewSessionSchema = z.object({"projectId": z.string(), "reviewSessionId": z.string(), "label": z.string(), "createdBy": z.string(), "status": z.union([z.literal("open"), z.literal("completed"), z.literal("expired")]), "revision": z.number(), "createdAt": z.number(), "expiresAt": z.number().optional(), "terminalAt": z.number().optional()}).strict().refine((value: unknown): boolean => checkDurableReviewSessionConstraints(value));

export const SaasReviewSelectorSchema = z.object({"reviewSessionId": z.string(), "projectId": z.string()}).strict();

export const CompleteReviewSessionParamsSchema = z.object({"reviewSessionId": z.string(), "projectId": z.string(), "expectedRevision": z.number(), "mutationId": z.string()}).strict();

export const ReviewHistoryParamsSchema = z.object({"reviewSessionId": z.string(), "projectId": z.string(), "limit": z.number(), "cursor": z.string().optional()}).strict();

export const ReviewTraceParamsSchema = z.object({"runtimeSessionId": z.string(), "issueId": z.string(), "limit": z.number(), "reviewSessionId": z.string(), "projectId": z.string()}).strict();

export const PersistIssueScreenshotParamsSchema = z.object({"mutationId": z.string(), "projectId": z.string(), "reviewSessionId": z.string(), "runtimeSessionId": z.string(), "issueId": z.string(), "referenceId": z.string()}).strict();

export const PersistedIssueAssetSchema = z.object({"availability": z.literal("ready"), "mimeType": z.union([z.literal("image/png"), z.literal("image/webp")]), "sha256": z.string(), "byteLength": z.number(), "width": z.number(), "height": z.number(), "capturedAt": z.number(), "assetId": z.string(), "projectId": z.string(), "reviewSessionId": z.string(), "runtimeSessionId": z.string(), "issueId": z.string(), "referenceId": z.string()}).strict().refine((value: unknown): boolean => checkPersistedIssueAssetConstraints(value));

export const PersistIssueScreenshotResultSchema = z.union([z.object({"mutationId": z.string(), "projectId": z.string(), "reviewSessionId": z.string(), "runtimeSessionId": z.string(), "issueId": z.string(), "referenceId": z.string(), "status": z.literal("stored"), "asset": PersistedIssueAssetSchema}).strict(), z.object({"mutationId": z.string(), "projectId": z.string(), "reviewSessionId": z.string(), "runtimeSessionId": z.string(), "issueId": z.string(), "referenceId": z.string(), "status": z.literal("unavailable"), "reason": z.union([z.literal("session-unavailable"), z.literal("artifact-unavailable"), z.literal("storage-unavailable")])}).strict()]);

export const IssueAssetLocatorSchema = z.object({"projectId": z.string(), "reviewSessionId": z.string(), "runtimeSessionId": z.string(), "issueId": z.string(), "referenceId": z.string()}).strict().refine((value: unknown): boolean => checkIssueAssetLocatorConstraints(value));

export const GetIssueAssetResultSchema = z.union([z.object({"projectId": z.string(), "reviewSessionId": z.string(), "runtimeSessionId": z.string(), "issueId": z.string(), "referenceId": z.string(), "status": z.literal("found"), "asset": PersistedIssueAssetSchema}).strict(), z.object({"projectId": z.string(), "reviewSessionId": z.string(), "runtimeSessionId": z.string(), "issueId": z.string(), "referenceId": z.string(), "status": z.literal("not-found")}).strict()]);

export const IssueAssetSelectorSchema = z.object({"assetId": z.string(), "projectId": z.string(), "reviewSessionId": z.string(), "runtimeSessionId": z.string(), "issueId": z.string(), "referenceId": z.string()}).strict();

export const ReadIssueAssetResultSchema = z.union([z.object({"assetId": z.string(), "projectId": z.string(), "reviewSessionId": z.string(), "runtimeSessionId": z.string(), "issueId": z.string(), "referenceId": z.string(), "status": z.literal("found"), "asset": PersistedIssueAssetSchema, "base64": z.string()}).strict(), z.object({"assetId": z.string(), "projectId": z.string(), "reviewSessionId": z.string(), "runtimeSessionId": z.string(), "issueId": z.string(), "referenceId": z.string(), "status": z.literal("not-found")}).strict(), z.object({"assetId": z.string(), "projectId": z.string(), "reviewSessionId": z.string(), "runtimeSessionId": z.string(), "issueId": z.string(), "referenceId": z.string(), "status": z.literal("unavailable"), "reason": z.union([z.literal("storage-unavailable"), z.literal("object-unavailable")])}).strict()]);

export const RemoveIssueAssetParamsSchema = z.object({"mutationId": z.string(), "assetId": z.string(), "projectId": z.string(), "reviewSessionId": z.string(), "runtimeSessionId": z.string(), "issueId": z.string(), "referenceId": z.string()}).strict();

export const RemoveIssueAssetResultSchema = z.object({"mutationId": z.string(), "assetId": z.string(), "projectId": z.string(), "reviewSessionId": z.string(), "runtimeSessionId": z.string(), "issueId": z.string(), "referenceId": z.string(), "status": z.literal("removed")}).strict();
