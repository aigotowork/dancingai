/** @aiPurpose Validate original grant wire values directly against their executable contract schemas. */
import type {z} from 'zod';
import {localFeedbackWireSchemas as schemas} from './contract.js';
const guard = <S extends z.ZodType>(schema: S) => (value: unknown): value is z.output<S> => schema.safeParse(value).success;
export const validateLocalFeedbackRequest = guard(schemas.LocalFeedbackRequest);
export const validateLocalFeedbackResponse = guard(schemas.LocalFeedbackResponse);
export const validateLocalFeedbackSession = guard(schemas.LocalFeedbackSession);
export const validateLocalFeedbackRejection = guard(schemas.LocalFeedbackRejection);
export const validateLocalFeedbackPageMetadata = guard(schemas.LocalFeedbackPageMetadata);
