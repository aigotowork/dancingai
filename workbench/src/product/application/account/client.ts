/** Browser adapter for the managed account routes. Project operations still use the Feedback SDK. */
import {createServiceLayout, projectEndpoint, serviceRequestSignal, serviceRefusalCode, serviceUrl} from '@dancingai/api/service';

import type {AccountProject, AccountUser} from '@dancingai/api/service/fetch';
export type {AccountProject, AccountUser};

export type TokenRole = 'submit' | 'manage' | 'publish';
export type IssuedTokens = Partial<Record<TokenRole, string>>;
type ProjectUpdate = Partial<Pick<AccountProject, 'name' | 'allowedOrigins' | 'status'>>;

class AccountError extends Error {
  constructor(readonly status: number, readonly code: string) {super(code);}
}
export const isAccountUnauthorized = (error: unknown) => error instanceof AccountError && error.status === 401;
export function accountMessage(error: unknown) {
  if (!(error instanceof AccountError)) return '无法连接账户服务，请重试。';
  if (error.status === 401) return '用户名或密码不正确，或登录已失效。';
  if (error.code === '当前密码错误') return '当前密码错误。';
  if (error.status === 403) return '当前账户无法执行此操作。';
  if (error.status === 404) return '该用户或项目不可用。';
  if (error.code === 'submit-token-not-recoverable') return '此令牌未保存或当前无法解密。可轮换提交令牌，再从这里查看。';
  if (error.code === 'project-disabled') return '项目已停用。';
  if (error.code === 'project-origin-limit') return '网页来源已达上限，请在项目设置删除不再使用的来源。';
  if (error.status === 409) return '此用户名或项目 ID 已存在。';
  if (error.status === 429) return '操作过于频繁，请稍后重试。';
  if (error.status === 400 || error.status === 422) return '无法保存，请核对输入。';
  return '账户服务暂不可用，请重试。';
}
export const accountConsoleHref = (base: string) => createServiceLayout(base).uiPath;
export const accountWorkbenchHref = (base: string, projectId: string) => createServiceLayout(projectEndpoint(base, projectId)).uiPath;

export function createAccountClient(base: string, signal: AbortSignal, onUnauthorized?: () => void) {
  async function request(path: string, method = 'GET', body?: object) {
    const response = await fetch(serviceUrl(base, 'account/' + path), {
      method, mode: 'same-origin', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
      signal: serviceRequestSignal(signal), ...(body !== undefined ? {headers: {'content-type': 'application/json'}, body: JSON.stringify(body)} : {}),
    });
    signal.throwIfAborted();
    if (!response.ok) {
      const code = await serviceRefusalCode(response, 'account-request-refused');
      if (response.status === 401 && path !== 'login' && !signal.aborted) onUnauthorized?.();
      throw new AccountError(response.status, code);
    }
    return response;
  }
  async function json<T>(path: string, method?: string, body?: object): Promise<T> {
    const value = await (await request(path, method, body)).json();
    signal.throwIfAborted();
    return value;
  }
  async function user(path: 'me' | 'login', method?: string, body?: object) {
    const {user} = await json<{user: AccountUser}>(path, method, body);
    if (typeof user?.username !== 'string' || (user.role !== 'admin' && user.role !== 'user')) throw Error('Invalid account identity');
    return user;
  }
  const projectPath = (id: string) => 'projects/' + encodeURIComponent(id);
  return {
    me: () => user('me'),
    login: (username: string, password: string) => user('login', 'POST', {username, password}),
    async logout() {
      try {await request('logout', 'POST', {});}
      catch (error) {if (!isAccountUnauthorized(error)) throw error;}
    },
    async changePassword(currentPassword: string, password: string) {await request('password', 'POST', {currentPassword, password});},
    listUsers: async () => (await json<{users: AccountUser[]}>('users')).users,
    createUser: (username: string, password: string) => json<{user: AccountUser}>('users', 'POST', {username, password}),
    async resetPassword(username: string, password: string) {
      await request('users/' + encodeURIComponent(username) + '/password', 'POST', {password});
    },
    listProjects: async () => (await json<{projects: AccountProject[]}>('projects')).projects,
    createProject: (input: {id: string; name: string; allowedOrigins: string[]}) =>
      json<{project: AccountProject; tokens: IssuedTokens}>('projects', 'POST', input),
    updateProject: (id: string, input: ProjectUpdate) =>
      json<{project: AccountProject}>(projectPath(id), 'PATCH', input),
    allowProjectOrigin: (id: string, origin: string) =>
      json<{project: AccountProject}>(projectPath(id) + '/origins', 'POST', {origin}),
    revealSubmitToken: (id: string) => json<{token: string}>(projectPath(id) + '/tokens/submit/reveal', 'POST', {}),
    rotateToken: (id: string, role: TokenRole) => json<{token: string}>(projectPath(id) + '/tokens/' + role, 'POST', {}),
  };
}
export type AccountClient = ReturnType<typeof createAccountClient>;
