/** @aiPurpose Recognize exact service addresses without granting server admission. */
import {isPrivateNetworkOrigin} from '@dancingai/inspection-contracts/protocol';
/** @aiPurpose Accept HTTPS and private-network HTTP addresses. @aiUsage Server exposure and credential policy remain with the explicitly configured host. */
export function isServiceOrigin(value: string): boolean {
  try {const url = new URL(value); return url.origin === value && (url.protocol === 'https:' || isPrivateNetworkOrigin(value));}
  catch {return false;}
}
