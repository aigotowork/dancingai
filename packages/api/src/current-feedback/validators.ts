/** @aiPurpose Validate finite original project wire values directly against executable schemas. */
import type {z} from 'zod';
import {currentFeedbackWireSchemas as schemas} from './contract.js';
const guard = <S extends z.ZodType>(schema: S) => (value: unknown): value is z.output<S> => schema.safeParse(value).success;
export const validateCurrentFeedbackRequest = guard(schemas.CurrentFeedbackRequest);
export const validateCurrentFeedbackResponse = guard(schemas.CurrentFeedbackResponse);
export const validateCurrentFeedbackSession = guard(schemas.CurrentFeedbackSession);
export const validateCurrentFeedbackRejection = guard(schemas.CurrentFeedbackRejection);
