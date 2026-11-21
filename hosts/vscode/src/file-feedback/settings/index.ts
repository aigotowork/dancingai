/** @aiPurpose Route ordinary settings to native Settings independently of data-runtime readiness. */
import {registerReviewCredential} from './provider.js';
import type {ReviewApi, ReviewContext, ReviewSessionAccess} from '../experience/contracts.js';

/** @aiPurpose Offer all settings without acquiring Node or a provider. @aiUsage VSCode owns User/workspace persistence; project YAML remains optional shared advanced configuration. */
export function createReviewSettings(api: ReviewApi, context: ReviewContext, session: ReviewSessionAccess): {open(): Promise<void>; dispose(): void} {
  const open = async () => {await api.commands.executeCommand('workbench.action.openSettings', '@ext:icomment.icomment-desktop-local');};
  const commands = [registerReviewCredential(api, context, () => session.snapshot().root), api.commands.registerCommand('icomment.files.settings', open),
    api.commands.registerCommand('icomment.files.setupRuntime', async () => {await api.commands.executeCommand('workbench.action.openSettings', '@id:icomment.files.runtimeExecutable');})];
  context.subscriptions.push(...commands);
  return {open, dispose() {for (const command of commands) command.dispose();}};
}
