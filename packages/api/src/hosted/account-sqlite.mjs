import Database from 'better-sqlite3';
import {lstat} from 'node:fs/promises';
import {join} from 'node:path';
import {accountSchema, openAccountService} from '../service/fetch.js';

/** The account service owns the schema and statements; this host owns one durable connection. */
export async function connectSqliteAccounts(root, create = false) {
  const filename = join(root, 'accounts.sqlite');
  const ownedFile = async path => {
    const file = await lstat(path).catch(error => {if (error.code !== 'ENOENT') throw error;});
    if (file && (!file.isFile() || file.nlink !== 1)) throw new TypeError('Account database files must be privately owned');
    return Boolean(file);
  };
  const existing = await ownedFile(filename);
  if (!existing && !create) return;
  await Promise.all([ownedFile(filename + '-wal'), ownedFile(filename + '-shm'), ownedFile(filename + '-journal')]);
  const connection = new Database(filename, {timeout: 1000, fileMustExist: !create});
  try {
    connection.pragma('foreign_keys = ON');
    connection.pragma('journal_mode = WAL');
    connection.pragma('synchronous = FULL');
    const batch = connection.transaction(statements => {
      for (const {sql, args = []} of statements) connection.prepare(sql).run(...args);
    });
    const db = {
      async first(sql, args = []) {return connection.prepare(sql).get(...args);},
      async all(sql, args = []) {return connection.prepare(sql).all(...args);},
      async batch(statements) {batch.immediate(statements);},
    };
    // Run the schema update under the same SQLite write lock as initialization.
    connection.transaction(() => {
      const columns = new Set(connection.pragma('table_info(acl_projects)').map(column => column.name));
      if (columns.has('submit')) {
        connection.exec('DROP TABLE IF EXISTS acl_project_submit_tokens; DROP TABLE IF EXISTS acl_submit_sessions; ALTER TABLE acl_projects DROP COLUMN submit;');
      }
      if (columns.has('publish')) connection.exec('ALTER TABLE acl_projects DROP COLUMN publish;');
      for (const sql of accountSchema) connection.exec(sql);
    }).immediate();
    return {db, close: () => connection.close()};
  } catch (error) {connection.close(); throw error;}
}

export async function openSqliteAccounts(root, options) {
  const connection = await connectSqliteAccounts(root, options.adminPassword !== undefined);
  if (!connection) return;
  try {
    const service = await openAccountService({...options, db: connection.db});
    if (service) return {service, close: connection.close};
  } catch (error) {connection.close(); throw error;}
  connection.close();
}
