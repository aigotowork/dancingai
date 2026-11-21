/** @aiPurpose Define untrusted external reply text and the fixed provenance retained by an ordinary current response. */
import type {CurrentRecord, CurrentResponse, CurrentAnnotation} from '../../records.js';
import type {FixedFeedbackResource} from '../contracts.js';

/** @aiPurpose Identify one exact frozen member and explicitly cited resource relationships. @aiUsage position is zero-based in fixed members; resources are unique zero-based indexes in that same share's resources array, never current paths or commands. */
export type ShareResponseDraft = {position: number; address: string; content: string; resources: number[]};
/** @aiPurpose Carry external discussion text against a selected fixed digest. @aiUsage No author, destination, workspace, status or action authority is accepted from this value. */
export type ShareResponsesDraft = {format: 'feedback-share-responses/1'; shareDigest: string; replies: ShareResponseDraft[]};
/** @aiPurpose Preserve an original resource claim and its byte-read result. @aiUsage A gap remains a gap; available verifies copied bytes during import and does not promise future availability. */
export type ShareResponseResource = {index: number; resource: FixedFeedbackResource; availability: 'available' | 'external' | 'unavailable'; reason?: string};
/** @aiPurpose Store interpretable fixed evidence alongside imported text. @aiUsage share.address/source are descriptive provenance; fixed original content and resource descriptors survive changes to the external response and manifest. No decision or status effect is implied. */
export type CurrentShareResponseBasis = {format: 'feedback-share-response-basis/1';
  share: {address: string; digest: string; version: string; source: string; title: string; createdAt: string};
  member: {position: number; address: string; record: CurrentRecord<CurrentAnnotation>};
  resources: ShareResponseResource[]; inputVersion: string;
};
/** @aiPurpose Distinguish an imported discussion response from handling decisions. @aiUsage content and author belong to the ordinary response; share_response retains its original fixed basis. */
export type CurrentShareResponseRecord = CurrentRecord<CurrentResponse> & {metadata: {share_response: CurrentShareResponseBasis}};
/** @aiPurpose Interpret externally editable saved response metadata. @aiUsage Malformed provenance stays visible and must not be described as validated fixed evidence. */
export type CurrentShareResponseRead = {kind: 'shared-response'; record: CurrentShareResponseRecord}
  | {kind: 'ordinary'; document: import('../../records.js').CurrentDocument}
  | {kind: 'invalid'; document: import('../../records.js').CurrentDocument; reason: string};
