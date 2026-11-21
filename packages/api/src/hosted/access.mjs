import {timingSafeEqual} from 'node:crypto';
import {Refusal} from './http.mjs';

/** Product-owned HTTP service actor; never creates or substitutes a native credential. */
export function createServiceAccess(access, {service, getOperator, projectId, allowedOrigins}) {
  if (access === undefined) return undefined;
  if (!access || !['public', 'token'].includes(access.mode) || !access.actor ||
      !/^service:[A-Za-z0-9_-]{1,128}$/.test(access.actor.id) ||
      Object.keys(access.actor).some(key => !['id', 'displayName'].includes(key)) ||
      access.actor.displayName !== undefined && (typeof access.actor.displayName !== 'string' || !access.actor.displayName.trim() || access.actor.displayName.length > 256) ||
      Object.keys(access).some(key => !['mode', 'actor', ...(access.mode === 'token' ? ['token'] : [])].includes(key)) ||
      access.mode === 'token' && (typeof access.token !== 'string' || !/^[!-~]{1,4096}$/.test(access.token))) throw new Refusal('invalid-service-access');
  const actor = {...access.actor}, mode = access.mode;
  const token = mode === 'token' ? Buffer.from(access.token) : undefined;
  const origins = new Set(allowedOrigins);
  return {mode, actor, async authorize(request) {
    const count = request.rawHeaders.filter((value, index) => index % 2 === 0 && value.toLowerCase() === 'authorization').length;
    if (mode === 'public') {
      if (count !== 0 || request.headers.authorization !== undefined) return false;
    } else {
      const header = request.headers.authorization;
      if (count !== 1 || typeof header !== 'string' || !/^Bearer [!-~]{1,4096}$/.test(header)) return false;
      const supplied = Buffer.from(header.slice(7));
      if (supplied.length !== token.length || !timingSafeEqual(supplied, token)) return false;
    }
    const origin = request.headers.origin;
    if (origin !== undefined && !origins.has(origin)) return false;
    const project = await service.projects.get(await service.forProject(getOperator(), projectId));
    return project.status === 'active' && (origin === undefined || project.allowedOrigins.includes(origin));
  }};
}
