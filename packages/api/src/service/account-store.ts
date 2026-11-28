import {createHash, randomBytes, timingSafeEqual, webcrypto} from 'node:crypto';
import {z} from 'zod';
import {managedProjectsSchema, openManagedProjects, type ManagedProject} from './project-configuration.js';

export interface AccountStatement {sql: string; args?: unknown[]}
export interface AccountDatabase {
  first<T>(sql: string, args?: unknown[]): Promise<T | undefined>;
  all<T>(sql: string, args?: unknown[]): Promise<T[]>;
  batch(statements: AccountStatement[]): Promise<void>;
}

export const accountSchema = [
  'CREATE TABLE IF NOT EXISTS acl_instance (singleton INTEGER PRIMARY KEY CHECK(singleton=1), server TEXT NOT NULL)',
  "CREATE TABLE IF NOT EXISTS acl_users (username TEXT PRIMARY KEY, role TEXT NOT NULL CHECK(role IN ('admin','user')), password TEXT NOT NULL)",
  'CREATE TABLE IF NOT EXISTS acl_sessions (digest TEXT PRIMARY KEY, username TEXT NOT NULL REFERENCES acl_users(username), expires INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS acl_sessions_user ON acl_sessions(username)',
  'CREATE TABLE IF NOT EXISTS acl_projects (id TEXT PRIMARY KEY, storage_id TEXT NOT NULL UNIQUE, name TEXT NOT NULL, status TEXT NOT NULL, owner TEXT NOT NULL REFERENCES acl_users(username), origins TEXT NOT NULL, inspection INTEGER NOT NULL, manage TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS acl_project_token_vault (project TEXT PRIMARY KEY REFERENCES acl_projects(id), sealed TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS acl_project_sessions (digest TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES acl_projects(id), origin TEXT NOT NULL, issuer TEXT NOT NULL, expires INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS acl_project_sessions_project ON acl_project_sessions(project)',
  'CREATE INDEX IF NOT EXISTS acl_project_sessions_expires ON acl_project_sessions(expires)',
  'CREATE INDEX IF NOT EXISTS acl_projects_owner ON acl_projects(owner,id)',
];

export const passwordInput = z.string().min(8).max(256);
export const usernameInput = managedProjectsSchema.shape.server.shape.id;
const fields = managedProjectsSchema.shape.projects.element.shape;
export const createProjectInput = z.strictObject({id: fields.id, name: fields.name, allowedOrigins: fields.allowedOrigins});
export const updateProjectInput = z.strictObject({name: fields.name.optional(), status: fields.status.unwrap().optional(), allowedOrigins: fields.allowedOrigins.unwrap().optional()});

export const digest = (value: string) => createHash('sha256').update(value).digest('hex');
export const issueToken = () => randomBytes(32).toString('hex');

const projectTokenAlphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
export function issueProjectToken() {
  for (;;) {
    let token = '';
    while (token.length < 12) {
      for (const byte of randomBytes(12 - token.length)) {
        // Keep exactly four equally likely byte values for each symbol.
        if (byte < 248) token += projectTokenAlphabet[byte % projectTokenAlphabet.length];
      }
    }
    if (/[0-9]/.test(token) && /[A-Za-z]/.test(token)) return token;
  }
}
async function derive(password: string, salt: string) {
  const key = await webcrypto.subtle.importKey('raw', Buffer.from(password), 'PBKDF2', false, ['deriveBits']);
  // Workers supports at most 100,000 iterations per PBKDF2 call.
  return Buffer.from(await webcrypto.subtle.deriveBits({name:'PBKDF2', hash:'SHA-256', salt:Buffer.from(salt, 'hex'), iterations:100000}, key, 256));
}
export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  return salt + ':' + (await derive(password, salt)).toString('hex');
}
export async function matchesPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(':');
  return !!salt && !!hash && timingSafeEqual(await derive(password, salt), Buffer.from(hash, 'hex'));
}

export interface User {username: string; role: 'admin' | 'user'}
export interface ProjectRow {
  id: string; storage_id: string; name: string; status: ManagedProject['status']; owner: string; origins: string;
  inspection: number; manage: string;
}
export function projectView(row: ProjectRow) {
  return {id:row.id, name:row.name, status:row.status, ownerUserId:row.owner, allowedOrigins:JSON.parse(row.origins) as string[],
    inspection:Boolean(row.inspection)};
}

export function insertProject(project: Pick<ManagedProject, 'id'|'name'|'status'|'allowedOrigins'|'inspection'>, owner: string,
    token: string, storageId: string): AccountStatement {
  return {sql:'INSERT INTO acl_projects(id,storage_id,name,status,owner,origins,inspection,manage) VALUES(?,?,?,?,?,?,?,?)',
    args:[project.id,storageId,project.name,project.status,owner,JSON.stringify(project.allowedOrigins),Number(project.inspection),
      digest(token)]};
}

export interface AccountOptions {
  db: AccountDatabase; endpoint: string; configuration: unknown;
  resolveSecret(reference: string): unknown; adminPassword?: string | undefined;
  projectTokenKey?: string | undefined;
  onProjectDisabled?(id: string): void | Promise<void>;
}

export const accountInstanceSql = 'SELECT server FROM acl_instance WHERE singleton=1';

/** Import exactly the validated secret values even if the provider changes during bootstrap. */
function accountManifest(configuration: unknown, resolveSecret: AccountOptions['resolveSecret']) {
  const resolved = new Map<string, string>();
  const manifest = openManagedProjects(configuration, ref => {
    const value = resolveSecret(ref);
    if (typeof value === 'string') resolved.set(ref, value);
    return value;
  });
  return {manifest, secret: (project: ManagedProject) => resolved.get(project.credentials.manage)!};
}

export async function initializeAccounts({db,configuration,adminPassword,resolveSecret}: AccountOptions) {
  const identity = managedProjectsSchema.shape.server.parse((configuration as {server?:unknown})?.server);
  const instance = () => db.first<{server:string}>(accountInstanceSql);
  let saved = await instance();
  if (!saved && adminPassword !== undefined) {
    passwordInput.parse(adminPassword);
    const {manifest, secret} = accountManifest(configuration, resolveSecret);
    const statements: AccountStatement[] = [
      {sql:'INSERT INTO acl_instance(singleton,server) VALUES(1,?)',args:[identity.id]},
      {sql:"INSERT INTO acl_users VALUES('admin','admin',?)",args:[await hashPassword(adminPassword)]},
    ];
    for (const {project} of manifest.projects.values()) {
      statements.push(insertProject(project, 'admin', secret(project), project.id));
    }
    // The singleton insert serializes competing first requests. The adapter commits the entire import atomically.
    try {await db.batch(statements);} catch (error) {if (!(await instance())) throw error;}
    saved = await instance();
  }
  if (saved && saved.server !== identity.id) throw new Error('Account database belongs to another server');
  return !!saved;
}
