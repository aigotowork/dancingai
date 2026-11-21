/** @aiPurpose Distinguish live returned objects from plain JSON values without serializing native instances. */
import type {ObjectRef} from './contracts.js';
/** @aiPurpose Mark an explicitly exposed object result. @aiUsage The core validates its scoped handle before returning a portable envelope. */
export class ReturnedObject {constructor(readonly handle:ObjectRef){}}
