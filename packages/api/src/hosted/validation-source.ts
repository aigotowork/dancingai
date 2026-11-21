/** @aiPurpose Bundle browser-safe executable schema guards and derive hosted mutation admission from native metadata. */
import {hostedFeedbackContract, feedbackRequestSchema, feedbackResponseSchema, feedbackRefusalSchema, feedbackUnknownSchema} from './contract.js';
export const validateFeedbackRequest = (value: unknown) => feedbackRequestSchema.safeParse(value).success;
export const validateFeedbackResponse = (value: unknown) => feedbackResponseSchema.safeParse(value).success;
export const validateFeedbackRefusal = (value: unknown) => feedbackRefusalSchema.safeParse(value).success;
export const validateFeedbackUnknown = (value: unknown) => feedbackUnknownSchema.safeParse(value).success;
export const writes = new Set(Object.entries(hostedFeedbackContract).filter(([, procedure]) => procedure['~orpc'].meta.effect === 'write').map(([name]) => name));
