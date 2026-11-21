/** Native HTTP composition consumes the same FeedbackClient; no Node provider or filesystem is acquired. */
import {isAbsolute, relative, sep} from 'node:path';
import {openRemoteApiClient, type ApiConnection, type RemoteApiOptions} from '@dancingai/api/sdk';
import {createFileFeedbackReadRecipe} from '@dancingai/cli/current-files';
import {ContractReviewClient} from './review-client.js';
import type {ReviewCalls, ReviewConnection, ReviewProvider} from './review-provider.js';

export type HttpReviewOptions = Pick<RemoteApiOptions, 'token' | 'fetch'> & {endpoint: string; projectId: string; root: string};

export class HttpReviewProvider implements ReviewProvider {
  readonly connection: Promise<ReviewConnection>;
  private stopped = false;
  private closed = false;
  private closing?: Promise<void>;
  private readonly projection: ContractReviewClient;
  private readonly pending = new Set<Promise<unknown>>();
  private constructor(private readonly api: ApiConnection, private readonly options: HttpReviewOptions) {
    this.projection = new ContractReviewClient(api.client.feedback, path => {
      const value = relative(options.root, path);
      if (!isAbsolute(path) || value === '..' || value.startsWith('..' + sep) || isAbsolute(value)) throw new Error('文件不在绑定的本地源码目录中。');
      return value.split(sep).join('/') || '.';
    });
    this.connection = Promise.resolve({kind: 'http', root: options.root, endpoint: options.endpoint, projectId: options.projectId});
  }
  static async open(options: HttpReviewOptions): Promise<HttpReviewProvider> {
    if (!isAbsolute(options.root)) throw new Error('请选择绝对的本地源码目录。');
    const fixed = Object.freeze({...options});
    const api = await openRemoteApiClient(fixed);
    try {
      // This must be the mounted native project gateway. Portable discovery is not native authority.
      await api.client.feedback.info({});
      return new HttpReviewProvider(api, fixed);
    } catch (error) {await api.close(); throw error;}
  }
  get available(): boolean {return !this.stopped;}
  get hasExited(): boolean {return this.closed;}
  call<K extends keyof ReviewCalls>(operation: K, input: ReviewCalls[K]['input']): Promise<ReviewCalls[K]['output']> {
    if (this.stopped) return Promise.reject(new Error('原 HTTP 评审连接已关闭。'));
    // Track the entire composite operation, not just its individual HTTP calls.
    const work = this.projection.call(operation, structuredClone(input)).catch((error: unknown) => {
      // Only a validated ingress refusal proves this call had no effect.
      const status = error && typeof error === 'object' && 'status' in error ? error.status : undefined;
      if (['create', 'status', 'importMaterial'].includes(operation) && typeof status === 'number' && status >= 400 && status < 500) {
        return {ok: false, effect: 'none', error: {code: 'http_refused', message: error instanceof Error ? error.message : String(error)}, ...(operation === 'importMaterial' ? {steps: []} : {})} as ReviewCalls[K]['output'];
      }
      throw error;
    });
    this.pending.add(work); void work.then(() => this.pending.delete(work), () => this.pending.delete(work));
    return work;
  }
  async readingRecipe(address: string): Promise<string> {
    const read = await this.call('read', {address});
    if ('error' in read.record || read.record.items[0]?.state !== 'valid' || !read.handoff) throw new Error('原远程意见当前不可读取。');
    return createFileFeedbackReadRecipe({...read.handoff, connection: {endpoint: this.options.endpoint, projectId: this.options.projectId, tokenEnv: 'DANCINGAI_TOKEN'}}).command;
  }
  close(): Promise<void> {
    this.stopped = true;
    return this.closing ??= (async () => {
      while (this.pending.size) await Promise.allSettled([...this.pending]);
      await this.api.close(); this.closed = true;
    })();
  }
}
