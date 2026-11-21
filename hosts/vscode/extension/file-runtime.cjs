/** @aiPurpose Read only the current explicit User executable, independently of old desktop policy. */
const {isAbsolute, resolve} = require("node:path");
/** @aiPurpose Reads the independent application-scope User Node selection lazily. */
exports.readFileRuntime = function readFileRuntime(api) {
  if (api.env.remoteName) throw new Error('Current-file Feedback requires a local desktop window');
  const executable = api.workspace.getConfiguration('icomment.files').inspect('runtimeExecutable')?.globalValue;
  if (executable === undefined || executable === '') return '';
  if (typeof executable !== 'string' || executable.includes('\0') || !isAbsolute(executable)) throw new Error('Set an absolute standalone Node 24.21+ executable in User icomment.files.runtimeExecutable; workspace values are ignored');
  return resolve(executable);
};
