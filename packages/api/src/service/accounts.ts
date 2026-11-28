import {projectTokenVault} from './project-token-vault.js';
import {sessionBearer, projectSessions} from './project-sessions.js';
import {timingSafeEqual} from 'node:crypto';
import {z} from 'zod';
import {parseServiceEndpoint} from './endpoint.js';
import {allowsPageOrigin, isPageOrigin} from './http.js';
import {MAX_PROJECT_ORIGINS} from './project-configuration.js';
import {createProjectInput, digest, hashPassword, initializeAccounts, insertProject, issueProjectToken, issueToken, matchesPassword,
  passwordInput, projectView, updateProjectInput, usernameInput, type AccountOptions, type ProjectRow, type User} from './account-store.js';

export {accountSchema, type AccountDatabase, type AccountStatement} from './account-store.js';
export type AccountProject = ReturnType<typeof projectView> & {projectTokenRecovery?: true};
export type AccountUser = User;
const sessionSeconds = 90 * 24 * 60 * 60;
const credentials = z.strictObject({username: usernameInput, password: passwordInput});
const newPassword = z.strictObject({password:passwordInput});
const allowOrigin = z.strictObject({origin: z.string().refine(isPageOrigin)});
const changePassword = newPassword.extend({currentPassword:passwordInput});
class Fault extends Error {
  constructor(readonly status: number, message: string) {super(message);}
}
const missing = () => new Fault(404,'未找到');
function reply(body: unknown, status = 200, cookie?: string) {
  return Response.json(body, {status, headers:{'cache-control':'no-store', 'x-content-type-options':'nosniff', ...(cookie ? {'set-cookie':cookie} : {})}});
}
async function readBody(request: Request) {
  if (request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json') throw new Fault(415,'需要 JSON 请求');
  const reader = request.body?.getReader();
  if (!reader) throw new Fault(400,'缺少请求内容');
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const {value,done} = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 32768) {void reader.cancel(); throw new Fault(413,'请求过大');}
      chunks.push(value);
    }
  } finally {reader.releaseLock();}
  try {return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;} catch {throw new Fault(400,'无效的 JSON');}
}
const visible = (user: User, row: ProjectRow) => user.role === 'admin' || row.owner === user.username;
type ProjectAccess = {storageId: string; project: ReturnType<typeof projectView>; role?: 'manage'; denied: boolean};

export async function openAccountService(options: AccountOptions) {
  if (!await initializeAccounts(options)) return;
  const {db} = options;
  const {origin, basePath} = parseServiceEndpoint(options.endpoint);
  const sessions = projectSessions(db, origin);
  const vault = options.projectTokenKey === undefined ? undefined : projectTokenVault(options.projectTokenKey,options.endpoint);
  async function saveProjectToken(project: string, storageId: string, token: string) {
    return vault ? {sql:'INSERT INTO acl_project_token_vault(project,sealed) VALUES(?,?) ON CONFLICT(project) DO UPDATE SET sealed=excluded.sealed',
      args:[project,await vault.seal(storageId, token)]}
      : {sql:'DELETE FROM acl_project_token_vault WHERE project=?',args:[project]};
  }
  const prefix = basePath + 'account/';
  const view = (row: ProjectRow): AccountProject => ({...projectView(row),
    ...(vault ? {projectTokenRecovery:true} : {})});
  const cookieName = 'dancingai_session_' + digest(basePath).slice(0,12);
  const cookie = (value: string, age: number) => cookieName + '=' + value + '; Path=' + basePath +
    '; HttpOnly; SameSite=Strict; Max-Age=' + age + (origin.startsWith('https:') ? '; Secure' : '');
  const userRecord = (username: string) => db.first<User & {password:string}>('SELECT * FROM acl_users WHERE username=?',[username]);
  const projectRow = (id: string) => db.first<ProjectRow>('SELECT * FROM acl_projects WHERE id=?',[id]);
  const sessionDigest = (request: Request) => {
    const value = (request.headers.get('cookie') ?? '').split(';').map(v => v.trim()).find(v => v.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
    return value && /^[0-9a-f]{64}$/.test(value) ? digest(value) : undefined;
  };
  const sessionUser = async (request: Request) => {
    const key = sessionDigest(request);
    return key ? db.first<User>('SELECT u.username,u.role FROM acl_sessions s JOIN acl_users u ON u.username=s.username WHERE digest=? AND expires>?',[key,Date.now()]) : undefined;
  };
  const sameOrigin = (request: Request) => {
    const source = request.headers.get('origin');
    const site = request.headers.get('sec-fetch-site');
    if (site && site !== 'same-origin' && site !== 'none') return false;
    return source === origin || (source === null && ['GET','HEAD'].includes(request.method));
  };
  async function project(id: string, request: Request): Promise<ProjectAccess | undefined> {
    const row = await projectRow(id);
    if (!row) return;
    const result: ProjectAccess = {storageId:row.storage_id, project:view(row), denied:false};
    const authorization = request.headers.get('authorization');
    if (authorization !== null) {
      const source = request.headers.get('origin');
      if (row.status !== 'active' || (source !== null && !allowsPageOrigin(source,origin,result.project.allowedOrigins,true))) return result;
      // Keep accepting saved short tokens, older long credentials, and browser grants.
      const bearer = /^Bearer ([A-Za-z0-9]{8}|[A-Za-z0-9]{12}|[!-~]{32,4096})$/.exec(authorization)?.[1];
      if (!bearer || bearer.includes(',')) return result;
      const admitted = sessionBearer.test(authorization) ? await sessions.admits(row, request, bearer) :
        timingSafeEqual(Buffer.from(digest(bearer),'hex'),Buffer.from(row.manage,'hex'));
      if (admitted) result.role = 'manage';
    } else if (sessionDigest(request)) {
      if (!sameOrigin(request)) return {...result, denied:true};
      const user = await sessionUser(request);
      if (user && !visible(user,row)) return {...result, denied:true};
      if (user && row.status === 'active') result.role = 'manage';
    }
    return result;
  }
  async function route(request: Request, path: string) {
    if (!sameOrigin(request) || request.headers.has('authorization')) throw new Fault(403,'禁止访问');
    const method = request.method;
    if (method === 'POST' && path === 'login') {
      const input = credentials.parse(await readBody(request));
      const stored = await userRecord(input.username);
      // Also derive a password for unknown usernames to keep login failure behavior uniform.
      const valid = await matchesPassword(input.password, stored?.password ?? '0'.repeat(32) + ':' + '0'.repeat(64));
      if (!stored || !valid) throw new Fault(401,'用户名或密码错误');
      const token = issueToken(), key = digest(token), now = Date.now();
      await db.batch([
        {sql:'DELETE FROM acl_sessions WHERE expires<=? OR digest=?',args:[now,sessionDigest(request) ?? '']},
        {sql:'INSERT INTO acl_sessions(digest,username,expires) SELECT ?,username,? FROM acl_users WHERE username=? AND password=?',
          args:[key,now + sessionSeconds * 1000,stored.username,stored.password]},
      ]);
      return reply({user:{username:stored.username,role:stored.role}},200,cookie(token,sessionSeconds));
    }
    const user = await sessionUser(request);
    if (!user) throw new Fault(401,'请登录');
    if (method === 'GET' && path === 'me') return reply({user});
    if (method === 'POST' && path === 'logout') {
      await db.batch([{sql:'DELETE FROM acl_sessions WHERE digest=?',args:[sessionDigest(request)]}]);
      return reply({},200,cookie('',0));
    }
    const parts = path.split('/');
    if (parts[0] === 'users' && user.role !== 'admin') throw new Fault(403,'需要管理员账户');
    if (method === 'GET' && path === 'users') return reply({users:await db.all<User>('SELECT username,role FROM acl_users ORDER BY username')});
    if (method === 'POST' && path === 'users') {
      const input = credentials.parse(await readBody(request)), password = await hashPassword(input.password);
      try {await db.batch([{sql:"INSERT INTO acl_users VALUES(?,'user',?)",args:[input.username,password]}]);}
      catch (err) {if (await userRecord(input.username)) throw new Fault(409,'用户名已存在'); throw err;}
      return reply({user:{username:input.username,role:'user'}},201);
    }
    const reset = parts.length === 3 && parts[0] === 'users' && parts[2] === 'password';
    if (method === 'POST' && (reset || path === 'password')) {
      const body = await readBody(request);
      const stored = await userRecord(reset ? parts[1]! : user.username);
      if (!stored) throw missing();
      if (reset && stored.role === 'admin') throw new Fault(403,'请通过个人账户修改密码');
      let password: string;
      if (reset) {
        password = newPassword.parse(body).password;
      } else {
        const change = changePassword.parse(body);
        if (!await matchesPassword(change.currentPassword, stored.password)) throw new Fault(403,'当前密码错误');
        password = change.password;
      }
      const hash = await hashPassword(password);
      await db.batch([
        {sql:'UPDATE acl_users SET password=? WHERE username=? AND password=?',args:[hash,stored.username,stored.password]},
        {sql:'DELETE FROM acl_sessions WHERE username=? AND EXISTS(SELECT 1 FROM acl_users WHERE username=? AND password=?)',args:[stored.username,stored.username,hash]},
      ]);
      if ((await userRecord(stored.username))?.password !== hash) throw new Fault(409,'账户已更新，请重试');
      return reply({},200,reset ? undefined : cookie('',0));
    }
    if (method === 'GET' && path === 'projects') {
      const rows = user.role === 'admin' ? await db.all<ProjectRow>('SELECT * FROM acl_projects ORDER BY id') :
        await db.all<ProjectRow>('SELECT * FROM acl_projects WHERE owner=? ORDER BY id',[user.username]);
      return reply({projects:rows.map(view)});
    }
    if (method === 'POST' && path === 'projects') {
      const input = createProjectInput.parse(await readBody(request));
      const token = issueProjectToken();
      const storageId = issueToken();
      try {await db.batch([insertProject({...input,status:'active',inspection:false},user.username,token,storageId),
        ...(vault ? [await saveProjectToken(input.id,storageId,token)] : [])]);}
      catch (err) {if (await projectRow(input.id)) throw new Fault(409,'项目 ID 已被使用'); throw err;}
      return reply({project:view((await projectRow(input.id))!),token},201);
    }
    if (parts[0] !== 'projects' || !parts[1]) throw missing();
    const row = await projectRow(parts[1]);
    if (!row || !visible(user,row)) throw missing();
    if (parts.length === 2 && method === 'GET') return reply({project:view(row)});
    if (parts.length === 2 && method === 'PATCH') {
      const input = updateProjectInput.parse(await readBody(request));
      const statements = [];
      if (input.name !== undefined) statements.push({sql:'UPDATE acl_projects SET name=? WHERE id=?',args:[input.name,row.id]});
      if (input.status !== undefined) statements.push({sql:'UPDATE acl_projects SET status=? WHERE id=?',args:[input.status,row.id]});
      if (input.allowedOrigins !== undefined) statements.push({sql:'UPDATE acl_projects SET origins=? WHERE id=?',args:[JSON.stringify(input.allowedOrigins),row.id]});
      if (input.status === 'disabled') statements.push({sql:'DELETE FROM acl_project_sessions WHERE project=?',args:[row.id]});
      if (statements.length) await db.batch(statements);
      if (input.status === 'disabled') await options.onProjectDisabled?.(row.id);
      return reply({project:view((await projectRow(row.id))!)});
    }
    if (parts.length === 3 && parts[2] === 'origins' && method === 'POST') {
      const target = allowOrigin.parse(await readBody(request)).origin;
      // Append against the current row so concurrent additions cannot erase existing origins.
      if (target !== origin) await db.batch([{
        sql:`UPDATE acl_projects SET origins=json_insert(origins, '$[#]', ?)
          WHERE id=? AND status='active' AND json_array_length(origins) < ?
            AND NOT EXISTS (SELECT 1 FROM json_each(origins) WHERE value IN ('*', ?))`,
        args:[target,row.id,MAX_PROJECT_ORIGINS,target],
      }]);
      const project = view((await projectRow(row.id))!);
      if (project.status !== 'active') throw new Fault(409,'project-disabled');
      if (!allowsPageOrigin(target,origin,project.allowedOrigins,true)) throw new Fault(409,'project-origin-limit');
      return reply({project});
    }
    if (parts.length === 4 && parts[2] === 'token' && parts[3] === 'reveal' && method === 'POST') {
      if (!vault || row.status !== 'active') throw missing();
      const saved = await db.first<{sealed:string}>('SELECT sealed FROM acl_project_token_vault WHERE project=?',[row.id]);
      if (saved) {
        const token = await vault.open(row.storage_id,saved.sealed).catch(()=>undefined);
        if (token && digest(token) === (await projectRow(row.id))?.manage) return reply({token});
      }
      throw new Fault(409,'project-token-not-recoverable');
    }
    if (parts.length === 3 && parts[2] === 'token' && method === 'POST') {
      const token = issueProjectToken();
      await db.batch([{sql:'UPDATE acl_projects SET manage=? WHERE id=?',args:[digest(token),row.id]},
        {sql:'DELETE FROM acl_project_sessions WHERE project=?',args:[row.id]}, await saveProjectToken(row.id,row.storage_id,token)]);
      return reply({token});
    }
    throw missing();
  }

  return {project, async projectSession(id: string, request: Request, revoke: boolean) {
    return sessions.handle(await projectRow(id), request, revoke);
  }, async isProjectActive(id: string) {
    return Boolean(await db.first("SELECT 1 FROM acl_projects WHERE id=? AND status='active'", [id]));
  }, async handle(request: Request) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith(prefix)) return;
    if (url.origin !== origin) return reply({error:'禁止访问'},403);
    try {return await route(request,url.pathname.slice(prefix.length));}
    catch (error) {
      if (error instanceof Fault) return reply({error:error.message},error.status);
      if (error instanceof z.ZodError) return reply({error:'请检查输入的字段、格式和长度'},400);
      throw error;
    }
  }};
}
export type AccountService = NonNullable<Awaited<ReturnType<typeof openAccountService>>>;
