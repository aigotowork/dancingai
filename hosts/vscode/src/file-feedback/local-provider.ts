/** Local acquisition retains the existing external Node process and its file-only controls. */
import {createFileFeedbackReadRecipe} from '@dancingai/cli/current-files';
import {FileFeedbackSession, type FileFeedbackLog} from './session.js';
import type {ReviewPreferences} from './settings/preferences.js';
import type {ReviewCalls, ReviewConnection, ReviewProvider} from './review-provider.js';

export class LocalReviewProvider implements ReviewProvider {
  readonly connection: Promise<ReviewConnection>;
  private constructor(readonly files: FileFeedbackSession) {
    this.connection = files.connection.then(({root, configuration}) => ({kind: 'files', root,
      ...(configuration.state === 'valid' ? {workspace: configuration.workspace} : {message: configuration.diagnostic})}));
  }
  static async open(runtime: string, root: string, preferences: () => ReviewPreferences, log?: FileFeedbackLog): Promise<LocalReviewProvider> {
    return new LocalReviewProvider(await FileFeedbackSession.open(runtime, root, preferences, log));
  }
  get available(): boolean {return this.files.available;}
  get hasExited(): boolean {return this.files.hasExited;}
  call<K extends keyof ReviewCalls>(operation: K, input: ReviewCalls[K]['input']): Promise<ReviewCalls[K]['output']> {return this.files.call(operation, input);}
  async readingRecipe(address: string): Promise<string> {
    const {root} = await this.connection, read = await this.call('read', {address});
    if ('error' in read.record) throw new Error(read.record.error.message);
    if (read.record.items[0]?.state !== 'valid' || read.handoff?.workspace !== root) throw new Error('原意见当前不可读取，请刷新列表或检查原文件。');
    return createFileFeedbackReadRecipe(read.handoff).command;
  }
  close(): Promise<void> {return this.files.close();}
}
