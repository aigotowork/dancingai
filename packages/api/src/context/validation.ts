/** @aiPurpose Validate canonical Context values and the HTTP projection's original read-link identity. */
import {contextContract} from '@dancingai/inspection-contracts/context';
import {contextImportReplySchema, type ContextImportReply, type ContextReadReply} from './contract.js';
import {parseContextReadUrl} from './links.js';
/** @aiPurpose Keep saved HTTP imports correlated with their original resource read URL. @aiUsage An absent/changed link is invalid remote evidence and does not authorize replay. */
export function validateContextImportReply(value: unknown): value is ContextImportReply {
  const parsed = contextImportReplySchema.safeParse(value);
  if (!parsed.success) return false;
  const {result, readUrl} = parsed.data;
  if (result.state === 'failed') return readUrl === undefined;
  if (!readUrl) return false;
  try {
    const url = parseContextReadUrl(readUrl);
    return url.searchParams.get('resourceAddress') === result.reference.resourceAddress;
  } catch {return false;}
}
/** @aiPurpose Reuse the canonical read schema without a duplicate lane/step guard table. @aiUsage Request identity is checked separately by the client. */
export function validateContextReadReply(value: unknown): value is ContextReadReply {
  return contextContract.read['~orpc'].outputSchema!.safeParse(value).success;
}
