/** @aiPurpose Remember an expiring, revocable project grant, never the original project token. */
import {REVOKE_PROJECT_SESSION_SUFFIX, PROJECT_SESSION_SUFFIX, serviceRequestSignal} from '@dancingai/api/service';
type Grant = {token: string; expires: number};
const key = (endpoint: string) => 'dancingai.project-session.v1:' + endpoint;
const valid = (grant: Grant | null): grant is Grant => !!grant && /^dp1_[0-9a-f]{64}$/.test(grant.token) && Number.isSafeInteger(grant.expires) && grant.expires > Date.now();

export function projectSessions(document: Document) {
  const view = document.defaultView!;
  function forget(endpoint: string) {
    try {view.localStorage.removeItem(key(endpoint));} catch {/* storage may be disabled */}
  }
  function read(endpoint: string): Grant | undefined {
    try {
      const raw = view.localStorage.getItem(key(endpoint));
      if (!raw) return;
      const grant = JSON.parse(raw);
      if (valid(grant)) return grant;
    } catch {/* unavailable, corrupt or expired */}
    forget(endpoint);
  }
  const post = (url: string, token: string, signal?: AbortSignal) => view.fetch(url, {method:'POST', credentials:'omit', redirect:'error',
    cache:'no-store', headers:{authorization:'Bearer ' + token}, signal:serviceRequestSignal(signal)});
  async function revoke(endpoint: string, token: string) {
    if (!(await post(endpoint + REVOKE_PROJECT_SESSION_SUFFIX,token)).ok) throw Error('已清除本地会话，服务端撤销未确认。会话到期后自动失效。');
  }
  async function issue(endpoint: string, token: string, signal: AbortSignal): Promise<Grant> {
    const response = await post(endpoint + PROJECT_SESSION_SUFFIX, token, signal);
    if (!response.ok) throw Error(response.status === 401 ? '保持连接需要当前项目的原始令牌。' :
      '此服务未能签发短期会话。');
    const grant = await response.json() as Grant;
    if (!valid(grant) || grant.token === token) throw Error('服务没有返回有效的短期会话。');
    try {view.localStorage.setItem(key(endpoint),JSON.stringify({token:grant.token,expires:grant.expires}));}
    catch {await revoke(endpoint,grant.token); throw Error('此页面不允许浏览器存储。');}
    return grant;
  }
  return {read, forget, issue, revoke};
}
