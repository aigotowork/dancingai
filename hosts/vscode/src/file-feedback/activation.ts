/** @aiPurpose Composes one lazy ReviewSession with native Comments, navigation and settings. */
import {copyContexts, sourceContext, inlineContexts} from './experience/copy-context.js';
import {createGitReview} from './experience/git-review.js';
import type { ReviewApi, ReviewContext } from './experience/contracts.js';
import { ReviewSession } from './experience/review-session.js';
import { InlineComments } from './inline/comments.js';
import { ReviewComments } from './experience/comments.js';
import { createReviewNavigation } from './navigation/index.js';
import { createReviewSettings } from './settings/index.js';
import type {FileFeedbackLog} from './session.js';

/** @aiPurpose Supplies explicit User runtime selection without project authority. @aiUsage The getter is called only after the user starts a review or settings action. */
export type FileFeedbackHostOptions = { runtimeExecutable(): string | Promise<string>; log?: FileFeedbackLog };
/** @aiPurpose Exposes one awaitable native host lifetime. @aiUsage Await close on deactivation; it stops UI admission and drains the owned Node child. */
export type FileFeedbackHost = { close(): Promise<void> };

/** @aiPurpose Registers a quiet native experience around one shared stateful session. @aiUsage Real extension activation supplies VSCode and the User runtime reader; idle activation opens no page or child. */
export function activateFileFeedbackHost(api: ReviewApi, context: ReviewContext, options: FileFeedbackHostOptions): FileFeedbackHost {
  const output = api.window.createOutputChannel('iComment', {log: true});
  const log: FileFeedbackLog = (event, detail) => {output.info(event, JSON.stringify(detail)); options.log?.(event, detail);};
  log('host.start', {version: context.extension.packageJSON.version, code: api.version, node: process.version});
  const showLog = api.commands.registerCommand('icomment.files.showLog', () => output.show(true));
  context.subscriptions.push(showLog, output);
  const session = new ReviewSession(api, context, {...options, log});
  const comments = new ReviewComments(api, context, session);
  const inline = new InlineComments(api, context, session);
  const copy = api.commands.registerCommand('icomment.files.copyContext', async () => {
    try {
      const editor = api.window.activeTextEditor;
      if (!editor || !['file', 'untitled'].includes(editor.document.uri.scheme)) throw new Error('请打开文件并选择需要复制的内容。');
      if (!api.workspace.isTrusted) throw new Error('请先信任工作区再复制上下文。');
      const contexts = editor.selections.flatMap(selection => {
        const inline = inlineContexts(api, editor.document, selection);
        const saved = comments.selectionContexts(editor.document, selection);
        return inline.length || saved.length ? [...inline, ...saved] : [sourceContext(editor.document, selection.isEmpty ? editor.document.lineAt(selection.start.line).range : selection)];
      });
      await copyContexts(api, contexts);
    } catch (error) {void api.window.showErrorMessage(error instanceof Error ? error.message : String(error));}
  });
  context.subscriptions.push(copy);
  const settings = createReviewSettings(api, context, session);
  const navigation = createReviewNavigation(api, context, session, { openSettings: () => settings.open() });
  const git = createGitReview(api, context, session);
  let closing: Promise<void> | undefined;
  return { close(): Promise<void> {
    return closing ??= (async () => {
      const drained = session.close(); copy.dispose(); navigation.dispose(); settings.dispose(); comments.dispose(); inline.dispose();
      try {await Promise.all([drained, git.close()]); log('host.closed', {});} catch (error) {log('host.closeFailed', {error: error instanceof Error ? error.message : String(error)}); throw error;}
    })();
  } };
}
