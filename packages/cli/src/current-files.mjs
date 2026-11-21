/** Produce a read recipe without resolving paths, opening stores or executing commands. */
export function createFileFeedbackReadRecipe(input) {
  for (const [name, value] of [['address', input.address], ['workspace', input.workspace]]) {
    if (typeof value !== 'string' || !value.trim() || value.includes('\0')) throw new TypeError(`${name} must be nonblank text without NUL`);
  }
  const storage = input.storage ?? {kind: 'files'};
  if (!storage || !['files', 'sqlite'].includes(storage.kind)) throw new TypeError('Unsupported Feedback storage');
  if (storage.kind === 'sqlite' && (typeof storage.database !== 'string' || !storage.database.trim() || storage.database.includes('\0'))) throw new TypeError('SQLite reading requires the original database path');
  if (input.connection) {
    const connection = input.connection;
    if ((connection.origin === undefined) === (connection.endpoint === undefined)) throw new TypeError('Select origin or endpoint');
    const args = ['--connection', 'remote', ...(connection.endpoint !== undefined ? ['--endpoint', connection.endpoint] : ['--origin', connection.origin])];
    for (const [field, flag] of [['projectId', '--project'], ['spaceId', '--space'], ['tokenEnv', '--token-env'], ['nativeTokenEnv', '--native-token-env'], ['clientOrigin', '--client-origin']]) {
      if (connection[field] !== undefined) args.push(flag, connection[field]);
    }
    for (const value of args) if (typeof value !== 'string' || !value.trim() || value.includes('\0')) throw new TypeError('Invalid remote reading configuration');
    // The unified host reserves `file` for local files; remote reads use the
    // canonical native contract command. JSON preserves option-looking IDs.
    const argv = ['service', 'feedback', 'records', 'read', ...args, '--input', JSON.stringify({address: input.address})];
    return {...input, storage, executable: 'icomment', argv, command: 'icomment ' + argv.map(quote).join(' ')};
  }
  const storageArgs = storage.kind === 'sqlite' ? ['--storage', 'sqlite', '--database', storage.database] : ['--storage', 'files'];
  const storageCommand = storage.kind === 'sqlite' ? ` --storage sqlite --database ${quote(storage.database)}` : ' --storage files';
  const argv = ['file', 'get', ...storageArgs, '--workspace', input.workspace, '--format', 'text', '--', input.address];
  return {...input, storage, executable: 'icomment', argv,
    command: `icomment file get${storageCommand} --workspace ${quote(input.workspace)} --format text -- ${quote(input.address)}`};
}
function quote(value) { return `'${value.replaceAll("'", "'\\''")}'`; }
