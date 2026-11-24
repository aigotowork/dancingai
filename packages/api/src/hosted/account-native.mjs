import {realpath} from 'node:fs/promises';
import {digest, insertProject, issueToken} from '../service/account-store.js';
import {openManagedProjects} from '../service/project-configuration.js';
import {connectSqliteAccounts} from './account-sqlite.mjs';

/** Register one Native project after its trusted operator bootstrap. Requires every writer to be stopped. */
export async function registerHostedNativeProject({dataDirectory, server: identity, project: input, resolveSecret}) {
  const secrets = new Map();
  const {server, projects} = openManagedProjects({server: identity, projects: [input]}, ref => {
    if (!secrets.has(ref)) secrets.set(ref, resolveSecret(ref));
    return secrets.get(ref);
  });
  const [{project}] = projects.values();
  if (!project.inspection) throw new TypeError('Native project setup requires inspection: true');
  const connection = await connectSqliteAccounts(await realpath(dataDirectory));
  if (!connection) throw new Error('Account mode is not initialized');
  const {db} = connection;
  try {
    if ((await db.first('SELECT server FROM acl_instance WHERE singleton=1'))?.server !== server.id) throw new Error('Account mode is not initialized for this server');
    if (await db.first('SELECT id FROM acl_projects WHERE id=?', [project.id])) throw new Error('An existing project cannot be replaced');
    const tokens = Object.fromEntries(Object.entries(project.credentials).filter(([, ref]) => ref !== undefined).map(([role, ref]) => [role, secrets.get(ref)]));
    for (const token of Object.values(tokens)) {
      if (await db.first('SELECT id FROM acl_projects WHERE ? IN (submit,manage,publish) LIMIT 1', [digest(token)])) throw new Error('A project credential is already registered');
    }
    await db.batch([insertProject(project, 'admin', tokens, issueToken())]);
  } finally {connection.close();}
}
