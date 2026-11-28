import {timingSafeEqual} from 'node:crypto';
import {z} from 'zod';
import {allowsPageOrigin, isPageOrigin} from './http.js';
import {projectIdPattern} from './projects.js';

const secretRef = z.string().regex(/^[A-Z][A-Z0-9_]{0,127}$/);
const name = z.string().trim().min(1).max(128);
const MAX_MANAGED_PROJECTS = 100;
export const MAX_PROJECT_ORIGINS = 64;
const MIN_PROJECT_SECRET_LENGTH = 32;
const MAX_PROJECT_SECRET_LENGTH = 4096;
const projectSecretPattern = new RegExp(`^[!-~]{${MIN_PROJECT_SECRET_LENGTH},${MAX_PROJECT_SECRET_LENGTH}}$`);
const BEARER_PREFIX = 'Bearer ';
export const managedProjectsSchema = z.strictObject({
  server: z.strictObject({id: z.string().regex(projectIdPattern), name}),
  projects: z.array(z.strictObject({
    id: z.string().regex(projectIdPattern), name, status: z.enum(['active', 'disabled']).default('active'),
    allowedOrigins: z.union([z.tuple([z.literal('*')]), z.array(z.string().refine(isPageOrigin)).max(MAX_PROJECT_ORIGINS)]).default([]),
    credentials: z.strictObject({manage: secretRef}),
    inspection: z.boolean().default(false),
  })).max(MAX_MANAGED_PROJECTS),
});
export type ManagedProjectsConfiguration = z.input<typeof managedProjectsSchema>;
export type ManagedProject = z.output<typeof managedProjectsSchema>['projects'][number];
export class ManagedProjectConfigurationError extends TypeError {
  constructor(readonly code: 'duplicate-project' | 'invalid-credential', readonly projectId: string, readonly role?: 'manage') {
    super(code === 'duplicate-project' ? 'Duplicate project ID' : 'Missing, invalid or reused project credential');
  }
}

/** Compare the secret within the selected project. Never search other projects for a grant. */
export function openManagedProjects(input: unknown, resolveSecret: (reference: string) => unknown) {
  const {server, projects} = managedProjectsSchema.parse(input);
  const ids = new Set<string>(), references = new Set<string>(), secrets = new Set<string>();
  return {server, projects: new Map(projects.map(project => {
    if (ids.has(project.id)) throw new ManagedProjectConfigurationError('duplicate-project', project.id);
    ids.add(project.id);
    const ref = project.credentials.manage;
    const value = resolveSecret(ref);
    if (references.has(ref) || typeof value !== 'string' || !projectSecretPattern.test(value) || value.includes(',') || secrets.has(value))
      throw new ManagedProjectConfigurationError('invalid-credential', project.id, 'manage');
    references.add(ref); secrets.add(value);
    const credential = Buffer.from(value);
    function authorize(header: string | undefined, origin: string | undefined, publicOrigin: string) {
      if (project.status !== 'active' || origin !== undefined && !allowsPageOrigin(origin, publicOrigin, project.allowedOrigins, true) ||
          !header?.startsWith(BEARER_PREFIX)) return;
      const secret = header.slice(BEARER_PREFIX.length);
      if (!projectSecretPattern.test(secret) || secret.includes(',')) return;
      const supplied = Buffer.from(secret);
      return supplied.length === credential.length && timingSafeEqual(supplied, credential);
    }
    return [project.id, {project, feedbackActor(header: string | undefined, origin: string | undefined, publicOrigin: string) {
      return authorize(header, origin, publicOrigin) ? feedbackProjectActor(project.id) : undefined;
    }, allowsPublication: (header: string | undefined, publicOrigin: string) => authorize(header, undefined, publicOrigin)}] as const;
  }))};
}

export type ManagedProjectAccess = ReturnType<typeof openManagedProjects>['projects'] extends Map<string, infer Access> ? Access : never;

export function feedbackProjectActor(projectId: string) {
  return {id: `service:${projectId}:manage`, spaceIds: [projectId], projectRole: 'manage' as const,
    capabilities: {create: true, reply: true, setStatus: true, observeCurrent: false}};
}
