/** VSCode owns explicit provider selection; credentials never belong to project JSON or logs. */
import type {ReviewApi, ReviewContext} from '../experience/contracts.js';
import {parseServiceEndpoint} from '@dancingai/api/service';

export function reviewProviderSettings(api: ReviewApi, root: string) {
  const settings = api.workspace.getConfiguration('icomment.feedback', api.Uri.file(root));
  const provider = settings.get<string>('provider') ?? 'files';
  if (provider !== 'files' && provider !== 'http') throw new Error('请选择 files 或 http Feedback provider。');
  if (provider === 'files') return {kind: 'files'} as const;
  const endpoint = settings.get<string>('endpoint') ?? '', projectId = settings.get<string>('projectId') ?? '';
  if (!endpoint || !projectId) throw new Error('请先配置 Feedback HTTP 服务地址和原生项目 ID。');
  if (!/^[A-Za-z0-9_-]{1,256}$/.test(projectId)) throw new Error('请配置有效的原生项目 ID。');
  return {kind: 'http', endpoint: parseServiceEndpoint(endpoint).url, projectId} as const;
}
export function reviewCredentialKey(endpoint: string, projectId: string): string {return 'icomment.feedback.http:' + JSON.stringify([endpoint, projectId]);}

export function registerReviewCredential(api: ReviewApi, context: ReviewContext, selectedRoot: () => string | undefined) {
  const command = api.commands.registerCommand('icomment.feedback.setCredential', async () => {
    try {
      const source = api.window.activeTextEditor?.document.uri;
      const folders = api.workspace.workspaceFolders ?? [];
      const root = selectedRoot() ?? (source && api.workspace.getWorkspaceFolder(source)?.uri.fsPath) ?? (folders.length === 1 ? folders[0]?.uri.fsPath : undefined);
      if (!root) throw new Error('请先选择要绑定的本地评审范围。');
      const settings = reviewProviderSettings(api, root);
      if (settings.kind !== 'http') throw new Error('请先在 Settings 中选择 HTTP provider、服务地址和项目 ID。');
      const token = await api.window.showInputBox({title: `Feedback 凭据 · ${settings.projectId}`, prompt: `服务：${settings.endpoint}。输入 Bearer token；留空删除已保存凭据。`, password: true, ignoreFocusOut: true});
      if (token === undefined) return;
      const key = reviewCredentialKey(settings.endpoint, settings.projectId);
      if (token) await context.secrets.store(key, token); else await context.secrets.delete(key);
    } catch (error) {void api.window.showErrorMessage(error instanceof Error ? error.message : String(error));}
  });
  context.subscriptions.push(command); return command;
}
