/** @aiPurpose Publish external fixed-share reply values and a browser-safe strict codec. */
export type * from './contracts.js';
export {parseShareResponses, decodeShareResponses, isCurrentShareResponseBasis, readCurrentShareResponse, SHARE_RESPONSES_LIMITS} from './codec.js';
