/** @aiPurpose Declare imported attachments, canonical Resource reads and separate association effects. */
import type {CurrentFailure, CurrentRecord, CurrentResource, CurrentResult, CurrentWriteResult, JsonObject} from '../model/model/index.js';

/** @aiPurpose Bound each import/read by default independently of transport limits. @aiUsage Hosts may supply a positive safe maxBytes override for an explicitly admitted operation; limits are checked before byte creation. */
export const CURRENT_RESOURCE_MAX_BYTES = 8 * 1024 * 1024;
/** @aiPurpose Import caller-supplied bytes as one owned copy and one Resource descriptor. @aiUsage name is a display filename, never a path; mediaType is a MIME essence. source is descriptive JSON provenance, never file/URL authority. No message is implicitly created or linked. */
export type CurrentResourceImportInput = {directory: string; name: string; mediaType: string; bytes: Uint8Array; source?: JsonObject; description?: string; maxBytes?: number};
/** @aiPurpose Describe the original current Resource and its normalized location. @aiUsage record retains all authored extension metadata. file/uri describe the current selected workspace basis; stored references remain carrier-relative. */
export type CurrentResourceDescription = {address: string; record: CurrentRecord<CurrentResource>; location: {kind: 'file'; file: string} | {kind: 'uri'; uri: string} | {kind: 'blob'; key: string}};
/** @aiPurpose Preserve each actual import effect without inventing a multi-file transaction. @aiUsage Paths are exact attempted destinations; not_attempted has no write. saved bytes may remain after descriptor refusal/unknown and are never implicitly deleted. */
export type CurrentResourceImportStep = {kind: 'bytes' | 'resource'; address: string; effect: 'not_attempted' | 'none' | 'saved' | 'unknown'; error?: CurrentFailure};
/** @aiPurpose Return an imported Resource or the original partial attempt. @aiUsage Inspect steps even on failure; effect partial means known earlier bytes survived, unknown means an attempted file's outcome is unknown. No automatic replay. */
export type CurrentResourceImportResult = {ok: true; value: CurrentResourceDescription; steps: CurrentResourceImportStep[]}
  | {ok: false; error: CurrentFailure; effect: 'none' | 'partial' | 'unknown'; steps: CurrentResourceImportStep[]};
/** @aiPurpose Return exact saved bytes with integrity verification or an unfetched external URI. @aiUsage bytes is not rendered/decoded text. Declared length/digest mismatch is a failed CurrentResult, not successful content; verification records which declared facts were checked. */
export type CurrentResourceContent = ({state: 'bytes'; resource: CurrentResourceDescription; bytes: Uint8Array; byteLength: number; digest: string; verification: {byteLength: boolean; digest: boolean}} & ({file: string; key?: never} | {key: string; file?: never}))
  | {state: 'external'; resource: CurrentResourceDescription; uri: string};
/** @aiPurpose Preserve original resource-list slots including missing or out-of-scope targets. @aiUsage The owner must be structurally valid. This reads descriptions, not attachment bytes; readResource establishes presence and verifies declared byte facts. */
export type CurrentResourceLink = {ref: string; address?: string; resource?: CurrentResourceDescription; error?: CurrentFailure};
/** @aiPurpose Read canonical Annotation.resources or Response.outputs without page-specific metadata. @aiUsage complete means every listed descriptor was readable; it does not mean all bytes were read. */
export type CurrentResourceLinks = {owner: string; field: 'resources' | 'outputs'; items: CurrentResourceLink[]; complete: boolean};
/** @aiPurpose Offer shared resource operations independently of transport/clipboard ownership. @aiUsage owner on readResource requires a current explicit resource relationship before bytes are read. Attachment/detachment change only the selected message, are idempotent by normalized address, and never delete shared files. */
export interface CurrentFileResources {
  importResource(input: CurrentResourceImportInput): Promise<CurrentResourceImportResult>;
  describeResource(address: string): Promise<CurrentResult<CurrentResourceDescription>>;
  readResource(address: string, options?: {owner?: string; maxBytes?: number}): Promise<CurrentResult<CurrentResourceContent>>;
  resources(owner: string): Promise<CurrentResult<CurrentResourceLinks>>;
  attachResource(owner: string, resource: string): Promise<CurrentWriteResult<{address: string}>>;
  detachResource(owner: string, resource: string): Promise<CurrentWriteResult<{address: string}>>;
}
