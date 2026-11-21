/** Links retain the original Context host's authentication and lifetime boundary. */
import {CONTEXT_MAX_IMAGES, contextLanes, validResourceAddress} from '@dancingai/inspection-contracts/context';
import type {ContextLane} from '@dancingai/inspection-contracts/context';
import {parseServiceEndpoint} from '../service/endpoint.js';
import {isServiceOrigin} from '../service/origin.js';

/** Share one canonical mount/address parser with the HTTP reply validator. This does not grant resource access. */
export function parseContextReadUrl(readUrl: string): URL {
  const url = new URL(readUrl);
  if (!isServiceOrigin(url.origin) || url.username || url.password || url.hash || !url.pathname.endsWith('/api/v1/context/read') || url.searchParams.getAll('resourceAddress').length !== 1 || !validResourceAddress(url.searchParams.get('resourceAddress')) || [...url.searchParams.keys()].some(key => key !== 'resourceAddress')) throw new TypeError('Expected the original canonical Context import readUrl');
  // Parse the original spelling so URL normalization cannot hide dot/encoded mount aliases.
  parseServiceEndpoint(readUrl.slice(0, readUrl.indexOf('?') - 'api/v1/context/read'.length));
  return url;
}

/** A lane URL can return explicit absence when that lane was not captured. */
export function contextReadUrl(readUrl: string, lane: ContextLane): string {
  const url = parseContextReadUrl(readUrl);
  if (!contextLanes.includes(lane)) throw new TypeError('Invalid Context lane');
  url.searchParams.set('lane', lane);
  return url.href;
}

/** Emit only for an actual captured/read visual entry; the original server checks existence. */
export function contextImageUrl(readUrl: string, index: number): string {
  const url = parseContextReadUrl(readUrl);
  if (!Number.isSafeInteger(index) || index < 0 || index >= CONTEXT_MAX_IMAGES) throw new TypeError('Invalid Context image index');
  url.pathname = url.pathname.slice(0, -'read'.length) + 'image';
  url.searchParams.set('index', String(index));
  return url.href;
}
