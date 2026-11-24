import {accountInstanceSql, passwordInput, projectView, type AccountDatabase, type AccountOptions, type ProjectRow} from './account-store.js';
import {managedProjectsSchema, ManagedProjectConfigurationError, openManagedProjects, type ProjectRole} from './project-configuration.js';
import {projectIdPattern} from './projects.js';

type Project = ReturnType<typeof projectView> & {storageId: string};
type Issue = {code: string; projectId?: string; role?: ProjectRole};

export type AccountMigrationReport = {
  schema: 'account-migration/1'; serverId?: string;
  mode: 'manifest' | 'account' | 'blocked'; readyToImport: boolean;
  projects: Project[]; issues: Issue[];
};

/** Observe the proposed namespace or the committed authority. This port cannot perform an import. */
export async function inspectAccountMigration(options: Pick<AccountOptions, 'configuration' | 'resolveSecret' | 'adminPassword' | 'publication'> & {
  db?: Pick<AccountDatabase, 'first' | 'all'>;
}): Promise<AccountMigrationReport> {
  const report: AccountMigrationReport = {schema:'account-migration/1', mode:'blocked', readyToImport:false, projects:[], issues:[]};
  const issue = (code: string) => {report.issues.push({code}); return report;};
  const config = options.configuration as {server?: unknown; projects?: unknown} | undefined;
  const identity = managedProjectsSchema.shape.server.safeParse(config?.server);
  if (!identity.success) return issue('invalid-server');
  report.serverId = identity.data.id;
  const own = managedProjectsSchema.shape.projects.element.shape, db = options.db;
  try {
    const initialized = await db?.first<{server: string}>(accountInstanceSql);
    if (initialized) {
      if (initialized.server !== report.serverId) return issue('server-mismatch');
      if (!await db!.first("SELECT 1 FROM acl_users WHERE username='admin' AND role='admin'")) return issue('account-state-incomplete');
      const rows = await db!.all<Pick<ProjectRow, 'id' | 'storage_id' | 'name' | 'status' | 'owner' | 'origins' | 'inspection'> & {has_publish: number; owner_exists: number}>(
        'SELECT p.id, p.storage_id, p.name, p.status, p.owner, p.origins, p.inspection, p.publish IS NOT NULL AS has_publish, u.username IS NOT NULL AS owner_exists FROM acl_projects p LEFT JOIN acl_users u ON u.username=p.owner ORDER BY p.id');
      report.projects = rows.map(({storage_id, has_publish, id, name, status, owner, origins, inspection, owner_exists}) => {
        if (!owner_exists || !projectIdPattern.test(storage_id) || ![0, 1].includes(inspection)) throw new Error('Invalid account project');
        return {id:own.id.parse(id), storageId:storage_id, name:own.name.parse(name), status:own.status.unwrap().parse(status),
          ownerUserId:own.id.parse(owner), allowedOrigins:own.allowedOrigins.unwrap().parse(JSON.parse(origins)),
          inspection:Boolean(inspection), publish:options.publication !== false && Boolean(has_publish)};
      });
      report.mode = 'account';
      if (!Array.isArray(config?.projects) || config.projects.length) issue('manifest-not-authoritative');
      return report;
    }
    if (db && await db.first('SELECT 1 FROM acl_users UNION ALL SELECT 1 FROM acl_projects LIMIT 1')) return issue('account-state-incomplete');
  } catch {return issue('account-state-unavailable');}
  const manifest = managedProjectsSchema.safeParse(config);
  if (!manifest.success) return issue('invalid-manifest');
  try {
    const {projects} = openManagedProjects(manifest.data, options.resolveSecret);
    report.projects = [...projects.values()].map(({project}) => ({id:project.id, storageId:project.id,
      name:project.name, status:project.status, ownerUserId:'admin', allowedOrigins:project.allowedOrigins,
      inspection:project.inspection, publish:options.publication !== false && !!project.credentials.publish,
    })).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  } catch (error) {
    if (!(error instanceof ManagedProjectConfigurationError)) return issue('credential-unavailable');
    report.issues.push({code:error.code, projectId:error.projectId, ...(error.role ? {role:error.role} : {})});
    return report;
  }
  report.mode = 'manifest';
  if (options.adminPassword === undefined) return issue('bootstrap-password-required');
  if (!passwordInput.safeParse(options.adminPassword).success) return issue('invalid-bootstrap-password');
  report.readyToImport = true;
  return report;
}
