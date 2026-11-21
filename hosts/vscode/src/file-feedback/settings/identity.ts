/** @aiPurpose Supply a visible default author for newly submitted messages in either storage mode. */
import {userInfo} from 'node:os';
import type {ReviewApi} from '../experience/contracts.js';

/** @aiPurpose Capture author settings at submission without changing old messages. @aiUsage Local username is a descriptive fallback, never an authenticated identity. */
export function reviewIdentity(api: ReviewApi, resource?: {toString(): string}): {author: string; role?: string} {
  const settings = api.workspace.getConfiguration('icomment.files', resource ? api.Uri.parse(resource.toString()) : undefined);
  const configured = settings.get<string>('author', '').trim();
  let author = configured;
  if (!author) {try {author = userInfo().username;} catch {author = '用户';}}
  const role = settings.get<string>('role', '').trim();
  return {author, ...(role ? {role} : {})};
}
