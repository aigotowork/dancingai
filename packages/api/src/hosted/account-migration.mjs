import {lstat} from 'node:fs/promises';
import {isAbsolute, join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {inspectAccountMigration} from '../service/fetch.js';

const entry = path => lstat(path).catch(error => {
  if (error.code !== 'ENOENT') throw error;
});

/** Read a stopped, private database copy without opening it in WAL mode or creating a database. */
export async function inspectHostedAccountMigration({dataDirectory, configuration, resolveSecret, adminPassword}) {
  if (!isAbsolute(dataDirectory)) throw new TypeError('Account data directory must be absolute');
  const filename = join(dataDirectory, 'accounts.sqlite');
  const stopped = async () => {
    const [file, ...sidecars] = await Promise.all(['', '-wal', '-shm', '-journal'].map(suffix => entry(filename + suffix)));
    if (sidecars.some(Boolean) || file && (!file.isFile() || file.nlink !== 1)) throw new TypeError('Expected a privately owned, closed account database copy without SQLite sidecars');
    return file;
  };
  const options = {configuration, resolveSecret, adminPassword}, before = await stopped();
  if (!before) return inspectAccountMigration(options);
  const {DatabaseSync} = await import('node:sqlite');
  const uri = pathToFileURL(filename);
  uri.searchParams.set('immutable', '1');
  const connection = new DatabaseSync(uri.href, {readOnly: true});
  try {
    const report = await inspectAccountMigration({...options, db: {
      async first(sql, args = []) {return connection.prepare(sql).get(...args);},
      async all(sql, args = []) {return connection.prepare(sql).all(...args);},
    }});
    const after = await stopped();
    if (!after || before.dev !== after.dev || before.ino !== after.ino || before.size !== after.size || before.mtimeMs !== after.mtimeMs || before.ctimeMs !== after.ctimeMs)
      throw new Error('Account database copy changed during inspection');
    return report;
  } finally {connection.close();}
}
