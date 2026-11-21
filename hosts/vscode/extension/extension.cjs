/** Activate current feedback and read-only original-work recovery independently of historical policy. */
const vscode = require('vscode');
const {readFileRuntime} = require('./file-runtime.cjs');
let files, recovery, closing;
function close() {
  return closing ??= (async () => {
    const results = await Promise.allSettled([files?.close(), recovery?.close()]);
    const failure = results.find(result => result.status === 'rejected');
    return failure ? {ok: false, error: {message: String(failure.reason?.message ?? failure.reason)}} : {ok: true};
  })();
}
exports.activate = async function activate(context) {
  const {activateFileFeedbackHost} = await import('@dancingai/editor/current');
  const {activateEditorRecovery} = await import('@dancingai/editor/recovery');
  const options = {runtimeExecutable: () => readFileRuntime(vscode)};
  files = activateFileFeedbackHost(vscode, context, options);
  recovery = activateEditorRecovery(vscode, context, options);
  await vscode.commands.executeCommand('setContext', 'icomment.history.available', true);
  context.subscriptions.push(vscode.commands.registerCommand('icomment.desktop.close', async () => {
    const result = await close();
    if (!result.ok) void vscode.window.showErrorMessage(`iComment 关闭未确认：${result.error.message}`);
    return result;
  }));
  return Object.freeze({close});
};
exports.deactivate = async function deactivate() {
  const result = await close();
  if (!result.ok) throw new Error(result.error.message);
};
