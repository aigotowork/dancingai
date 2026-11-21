/** @aiPurpose Define the binding methods used by Cloudflare Feedback without depending on global Workers types. */
import type {DatabaseFeedbackDocuments} from '../database.js';

/** @aiPurpose Isolate a Feedback deployment and space even when they share a database and bucket. */
export type CloudflareFeedbackScope = {serverId: string; spaceId: string};

export type D1FeedbackStore = DatabaseFeedbackDocuments;

type D1Scalar = string | number;
interface D1Statement {
  bind(...values: D1Scalar[]): D1Statement;
  all<T>(): Promise<{success: boolean; results: T[]}>;
  run(): Promise<{success: boolean; meta: {changes: number}}>;
}

/** @aiPurpose Accept a native D1Database binding or a test implementation of the methods actually used. */
export interface D1FeedbackBinding {
  prepare(query: string): D1Statement;
}

interface R2ByteObject {
  size: number;
  body: {cancel(): Promise<void>};
  arrayBuffer(): Promise<ArrayBuffer>;
}

/** @aiPurpose Accept a native R2Bucket binding; Feedback owns no public URL or bucket lifecycle. */
export interface R2FeedbackBinding {
  get(key: string): Promise<R2ByteObject | null>;
  put(key: string, value: Uint8Array, options: {onlyIf: {etagDoesNotMatch: string}}): Promise<object | null>;
}
