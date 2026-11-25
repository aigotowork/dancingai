/** @aiPurpose Issue and revoke short-lived bearer grants scoped to a single project and page origin. */
import {timingSafeEqual} from 'node:crypto';
import {digest, issueToken, type AccountDatabase, type ProjectRow} from './account-store.js';
import {allowsPageOrigin, isPageOrigin, portableCors} from './http.js';

export const sessionBearer = /^Bearer (ds1_[0-9a-f]{64})$/;
const lifetime = 30 * 60 * 1000;
function pageOrigin(request: Request, serverOrigin: string) {
  return request.headers.get('origin') ?? (request.headers.get('sec-fetch-site') === 'same-origin' ? serverOrigin : null);
}

export function submitSessions(db: AccountDatabase, serverOrigin: string) {
  return {
    async admits(row: ProjectRow, request: Request, token: string) {
      const origin = pageOrigin(request, serverOrigin);
      return !!origin && allowsPageOrigin(origin, serverOrigin, JSON.parse(row.origins), true) &&
        !!await db.first('SELECT 1 FROM acl_submit_sessions WHERE digest=? AND project=? AND origin=? AND issuer=? AND expires>?',
          [digest(token), row.id, origin, row.submit, Date.now()]);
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
        await db.batch([{sql:'DELETE FROM acl_submit_sessions WHERE digest=? AND project=? AND origin=?',args:[digest(token),row.id,origin]}]);
        return empty(204);
      }
      // Only the original submit credential can issue a session, never a login or a previous session.
      const bearer = /^Bearer ([!-~]{1,4096})$/.exec(auth)?.[1];
      if (!bearer || !timingSafeEqual(Buffer.from(digest(bearer),'hex'),Buffer.from(row.submit,'hex'))) return empty(401);
      const token = 'ds1_' + issueToken(), now = Date.now(), expires = now + lifetime;
      const key = digest(token);
      await db.batch([
        {sql:'DELETE FROM acl_submit_sessions WHERE expires<=?', args:[now]},
        {sql:`INSERT INTO acl_submit_sessions(digest,project,origin,issuer,expires)
          SELECT ?,id,?,submit,? FROM acl_projects WHERE id=? AND status='active' AND submit=? AND origins=?
          AND (SELECT count(*) FROM acl_submit_sessions WHERE project=?)<256`,args:[key,origin,expires,row.id,row.submit,row.origins,row.id]},
      ]);
      if (!await db.first('SELECT 1 FROM acl_submit_sessions WHERE digest=?',[key])) return empty(409);
      return Response.json({token,expires}, {headers});
    },
  };
}
