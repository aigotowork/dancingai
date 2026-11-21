/** @aiPurpose Define the reference and placement policies borrowed by storage-independent Feedback use cases. */
import type {CurrentFileAnnotationInput, CurrentFileReplyInput} from './creation-contracts.js';
import type {CurrentResourceImportInput} from './resource-contracts.js';

/** @aiPurpose Resolve and persist references within one selected storage instance. @aiUsage Resolution validates syntax but grants no read authority; authored must preserve the canonical identity when resolved again. */
export interface FeedbackReferences {
  reference(owner: string, ref: string, directory?: boolean): string;
  authored(owner: string, canonical: string): string;
}

/** @aiPurpose Delegate address allocation hints to the selected storage binding. @aiUsage Placement has no write effect; collection returns an optional allocator key. Resource file is the byte port key, with kind selecting file or blob metadata. Input format/directory hints are interpreted only by the binding. */
export interface FeedbackPlacement {
  annotation(input: CurrentFileAnnotationInput): string;
  reply(root: string, sequence: number, input: CurrentFileReplyInput): string;
  resource(input: CurrentResourceImportInput, token: string): {address: string; file: string; kind?: 'file' | 'blob'};
  collection(address: string): string | undefined;
}
