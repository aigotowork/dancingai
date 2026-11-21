/** Browser-safe references to the registered portable current-observation contract. */
import type {z} from 'zod';
import {feedbackSchemas, feedbackServiceContract} from './schema.js';

export const portableObservationInputSchema = feedbackSchemas.portableObservationInput;
export const portableObservationResultSchema = feedbackSchemas.portableObservationResult;
export type PortableObservationInput = z.input<typeof portableObservationInputSchema>;
export type PortableObservationResult = z.output<typeof portableObservationResultSchema>;

export const portableObservationProcedure = feedbackServiceContract.observeCurrent;
