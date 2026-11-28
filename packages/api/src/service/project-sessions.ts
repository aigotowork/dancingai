/** @aiPurpose Issue and revoke browser grants scoped to the original project, origin and token. */
import {timingSafeEqual} from 'node:crypto';
import {digest, issueToken, type AccountDatabase, type ProjectRow} from './account-store.js';
import {allowsPageOrigin, isPageOrigin, portableCors} from './http.js';

export const sessionBearer = /^Bearer (dp1_[0-9a-f]{64})$/;
const projectLifetime = 30 * 24 * 60 * 60 * 1000;
function pageOrigin(request: Request, serverOrigin: string) {
  return request.headers.get('origin') ?? (request.headers.get('sec-fetch-site') === 'same-origin' ? serverOrigin : null);
}

export function projectSessions(db: AccountDatabase, serverOrigin: string) {
  return {
    async admits(row: ProjectRow, request: Request, token: string) {
      const origin = pageOrigin(request, serverOrigin);
      return !!origin && allowsPageOrigin(origin, serverOrigin, JSON.parse(row.origins), true) &&
        !!await db.first('SELECT 1 FROM acl_project_sessions WHERE digest=? AND project=? AND origin=? AND issuer=? AND expires>?',
          [digest(token), row.id, origin, row.manage, Date.now()]);
    },
    async handle(row: ProjectRow | undefined, request: Request, revoke: boolean): Promise<Response> {
      const allowed: string[] = row ? JSON.parse(row.origins) : [];
      const cors = portableCors({method:request.method, header:key=>request.headers.get(key) ?? undefined}, serverOrigin, allowed);
      const headers = {...cors.headers, 'cache-control':'no-store'};
      const empty = (status: number) => new Response(null, {status,headers});
      if (cors.status) return empty(cors.status);
      if (!row || row.status !== 'active') return empty(404);
      if (request.method !== 'POST') return empty(405);
      const origin = pageOrigin(request, serverOrigin);
      if (!origin || !isPageOrigin(origin) || !allowsPageOrigin(origin,serverOrigin,allowed,true)) return empty(403);
      const auth = request.headers.get('authorization') ?? '';
      if (revoke) {
        const token = sessionBearer.exec(auth)?.[1];
        if (!token) return empty(401);
        await db.batch([{sql:'DELETE FROM acl_project_sessions WHERE digest=? AND project=? AND origin=?',args:[digest(token),row.id,origin]}]);
        return empty(204);
      }
      // A login or a previous browser grant cannot issue another grant.
      const bearer = /^Bearer ([!-~]{1,4096})$/.exec(auth)?.[1];
      if (!bearer) return empty(401);
      const issuer = digest(bearer), keyBytes = Buffer.from(issuer,'hex');
      if (!timingSafeEqual(keyBytes,Buffer.from(row.manage,'hex'))) return empty(401);
      const token = 'dp1_' + issueToken(), now = Date.now(), expires = now + projectLifetime;
      const key = digest(token);
      await db.batch([
        {sql:'DELETE FROM acl_project_sessions WHERE expires<=?', args:[now]},
        {sql:`INSERT INTO acl_project_sessions(digest,project,origin,issuer,expires)
          SELECT ?,id,?,?,? FROM acl_projects WHERE id=? AND status='active' AND manage=? AND origins=?
          AND (SELECT count(*) FROM acl_project_sessions WHERE project=?)<256`,args:[key,origin,issuer,expires,row.id,issuer,row.origins,row.id]},
      ]);
      if (!await db.first('SELECT 1 FROM acl_project_sessions WHERE digest=?',[key])) return empty(409);
      return Response.json({token,expires}, {headers});
    },
  };
}
