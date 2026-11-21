/** The hosted public schema must also keep optional fields separate from its JSON index. */
import type {FeedbackOperations} from '@dancingai/api/hosted/contract';
import type {JsonObject} from '@dancingai/feedback/model';

type Reply = FeedbackOperations['reply']['input'];
const omitted: Reply = {address: 'reply.yaml', to: 'annotation.yaml', content: 'Original reply'};
const extended: Reply = {...omitted, outputs: ['evidence.yaml'], tags: ['review'], original: {values: [1, null, true]}};
const json: JsonObject = extended;

// @ts-expect-error a present outputs value must be an array, never undefined
const invalidOutputs: Reply = {...omitted, outputs: undefined};
// @ts-expect-error authored extension values must remain JSON
const invalidExtension: Reply = {...omitted, original: undefined};
void json;
void invalidOutputs;
void invalidExtension;

// The embedded consumer depends only on deliberate public entry points.
import {createInspectionServiceBinding, type InspectionServiceOptions, type ServiceGrant} from '@dancingai/api/binding';
import type {FeedbackObservationGrant} from '@dancingai/api/service';
const observation: FeedbackObservationGrant = {population: 'owner', generation: 'explicit-complete-policy/1'};
const grant: ServiceGrant = {read: true, create: false, reply: false, setStatus: false, observation};
const configure = (options: InspectionServiceOptions) => createInspectionServiceBinding(options);
void grant; void configure;
