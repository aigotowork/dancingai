import {PROTOCOL_VERSION, connectionRoleSchema} from "../transport/catalog.js";
import {checkDocumentAssociationChallengeConstraints} from "../transport/document-association.js";
import {checkSetEventAssociationParamsConstraints} from "../transport/event-association.js";
import {checkRuntimeInfoConstraints, checkRuntimeRegistrationConstraints, checkRuntimeSessionConstraints, checkServerListSessionsResultConstraints, checkServerPingResultConstraints} from "../transport/foundation.js";
/** Native wire value schemas; public declarations infer their values from these definitions. */
import {z} from "zod";
import {ReviewUnavailableReasonSchema} from "./review-issue.js";

export const ServerPingResultSchema = z.object({"pong": z.literal(true), "timestamp": z.number()}).strict().refine((value: unknown): boolean => checkServerPingResultConstraints(value));

export const RuntimeSessionSchema = z.object({"id": z.string(), "projectId": z.string(), "appName": z.string(), "route": z.string().optional(), "url": z.string().optional(), "connectedAt": z.number()}).strict().refine((value: unknown): boolean => checkRuntimeSessionConstraints(value));

export const ServerListSessionsResultSchema = z.object({"sessions": z.array(RuntimeSessionSchema)}).strict().refine((value: unknown): boolean => checkServerListSessionsResultConstraints(value));

export const RuntimeRegistrationSchema = z.object({"role": z.literal("runtime"), "protocolVersion": z.literal(PROTOCOL_VERSION), "appName": z.string(), "route": z.string().optional(), "url": z.string().optional(), "userAgent": z.string().optional()}).strict().refine((value: unknown): boolean => checkRuntimeRegistrationConstraints(value));

export const RuntimeInfoSchema = z.object({"protocolVersion": z.literal(PROTOCOL_VERSION), "appName": z.string(), "route": z.string().optional(), "url": z.string().optional(), "componentCount": z.number(), "capabilities": z.array(z.string())}).strict().refine((value: unknown): boolean => checkRuntimeInfoConstraints(value));

export const SetEventAssociationParamsSchema = z.union([z.object({"action": z.literal("set"), "sessionId": z.string()}).strict(), z.object({"action": z.literal("clear")}).strict()]).refine((value: unknown): boolean => checkSetEventAssociationParamsConstraints(value));

export const EventAssociationSchema = z.union([z.object({"status": z.literal("associated"), "sessionId": z.string()}).strict(), z.object({"status": z.literal("cleared")}).strict()]);

export const SetEventAssociationResultSchema = z.object({"association": EventAssociationSchema}).strict();

export const DocumentAssociationChallengeSchema = z.object({"challengeId": z.string(), "issuedAt": z.number()}).strict().refine((value: unknown): boolean => checkDocumentAssociationChallengeConstraints(value));

export const ProveRuntimeDocumentResultSchema = z.union([z.object({"challengeId": z.string(), "issuedAt": z.number(), "projectId": z.string(), "sessionId": z.string(), "status": z.union([z.literal("not-found"), z.literal("matched")])}).strict(), z.object({"challengeId": z.string(), "issuedAt": z.number(), "projectId": z.string(), "sessionId": z.string(), "status": z.literal("unavailable"), "reason": ReviewUnavailableReasonSchema}).strict()]);

export const ConnectionRoleSchema = connectionRoleSchema;
