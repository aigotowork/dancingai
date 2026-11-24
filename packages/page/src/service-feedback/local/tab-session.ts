/** @aiPurpose Keep only a server-issued, expiring submit grant in this page origin's tab storage. */
import {REVOKE_SUBMIT_SESSION_SUFFIX, SUBMIT_SESSION_SUFFIX, serviceRequestSignal} from '@dancingai/api/service';
type Grant = {token: string; expires: number};
const key = (endpoint: string) => 'dancingai.submit-session.v1:' + endpoint;
const valid = (grant: Grant | null): grant is Grant => !!grant && /^ds1_[0-9a-f]{64}$/.test(grant.token) && Number.isSafeInteger(grant.expires) && grant.expires > Date.now();

export function tabSessions(document: Document) {
  const view = document.defaultView!;
  function forget(endpoint: string) {try {view.sessionStorage.removeItem(key(endpoint));} catch {/* storage may be disabled */}}
  function read(endpoint: string): Grant | undefined {
    try {
      const raw = view.sessionStorage.getItem(key(endpoint));
      if (!raw) return;
      const grant = JSON.parse(raw);
      if (valid(grant)) return grant;
    } catch {/* unavailable, corrupt or expired */}
    forget(endpoint);
  }
  const post = (url: string, token: string, signal?: AbortSignal) => view.fetch(url, {method:'POST', credentials:'omit', redirect:'error',
    cache:'no-store', headers:{authorization:'Bearer ' + token}, signal:serviceRequestSignal(signal)});
  async function revoke(endpoint: string, token: string) {
    if (!(await post(endpoint + REVOKE_SUBMIT_SESSION_SUFFIX,token)).ok) throw Error('已清除本地会话，服务端撤销未确认。会话到期后自动失效。');
  }
  async function issue(endpoint: string, token: string, signal: AbortSignal): Promise<Grant> {
    const response = await post(endpoint + SUBMIT_SESSION_SUFFIX, token, signal);
    if (!response.ok) throw Error(response.status === 401 ? '保持连接需要当前项目的原始 submit 令牌。' :
      '此服务未能签发短期会话。取消勾选后可尝试普通连接。');
    const grant = await response.json() as Grant;
    if (!valid(grant) || grant.token === token) throw Error('服务没有返回有效的短期会话。');
    try {view.sessionStorage.setItem(key(endpoint),JSON.stringify({token:grant.token,expires:grant.expires}));}
    catch {await revoke(endpoint,grant.token); throw Error('此页面不允许标签页存储，请取消勾选后连接。');}
    return grant;
  }
  return {read, forget, issue, revoke};
}
