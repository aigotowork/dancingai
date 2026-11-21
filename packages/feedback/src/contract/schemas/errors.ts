/** Transport interruption retains the exact requested operation without authorizing replay. */
import {z} from 'zod';
import {jsonSchema} from './records.js';

export const outcomeUnknownDataSchema = z.strictObject({path: z.array(z.string()), originalRequest: jsonSchema});
export type FeedbackOutcomeUnknownData = z.infer<typeof outcomeUnknownDataSchema>;
