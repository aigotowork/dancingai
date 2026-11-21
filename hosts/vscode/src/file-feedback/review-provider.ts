/** Review operations borrow native contract values; storage controls remain provider capabilities. */
import type {FileFeedbackWorkspace} from '@dancingai/feedback/storage/files';
import type {CurrentDraft, CurrentWriteResult, CurrentResult} from '@dancingai/feedback/model';
import type {CurrentResourceImportResult, CurrentResourceLinks, FeedbackHandoff} from '@dancingai/feedback/node';
import type {DisplayAnnotation, DisplayQuery, DisplayRead, DisplayResponse} from './reading-presentation.js';
import type {OriginalMaterial} from './experience/original-materials.js';
import type {FileFeedbackSession} from './session.js';

export type ReviewCalls = {
  importMaterial: { input: {directory: string; material: OriginalMaterial}; output: CurrentResourceImportResult };
  resources: {input: {owner: string}; output: CurrentResult<CurrentResourceLinks>};
  readMaterial: {input: {owner: string; address: string}; output: {name: string; text: string; source: unknown}};
  relative: { input: { path: string }; output: string };
  context: { input: { file: string; refresh?: boolean; changes?: 'known' }; output: { target: string; result: DisplayQuery<DisplayAnnotation> } };
  project: { input: undefined; output: { target: string; result: DisplayQuery<DisplayAnnotation> } };
  all: { input: { limit: number; refresh?: boolean }; output: DisplayQuery<DisplayAnnotation> };
  read: { input: { address: string }; output: { address?: string; handoff?: FeedbackHandoff; record: DisplayQuery<DisplayRead>; embeddedResponses: DisplayQuery<DisplayResponse> } };
  responses: { input: { address: string }; output: DisplayQuery<DisplayResponse> };
  create: { input: { directory: string; draft: CurrentDraft }; output: CurrentWriteResult<{ address: string }> };
  status: { input: { address: string; status: string }; output: CurrentWriteResult<{ address: string }> };
};
export const reviewOperations: readonly (keyof ReviewCalls)[] = ['relative', 'context', 'project', 'all', 'read', 'responses', 'importMaterial', 'resources', 'readMaterial', 'create', 'status'];
export type ReviewConnection = {kind: 'files' | 'http'; root: string; workspace?: FileFeedbackWorkspace; message?: string; endpoint?: string; projectId?: string};

/** One selected provider owns its admission, calls and awaited lifetime. Views borrow it through ReviewSession. */
export interface ReviewProvider {
  readonly connection: Promise<ReviewConnection>;
  readonly available: boolean;
  readonly hasExited: boolean;
  readonly files?: FileFeedbackSession;
  call<K extends keyof ReviewCalls>(operation: K, input: ReviewCalls[K]['input']): Promise<ReviewCalls[K]['output']>;
  readingRecipe(address: string): Promise<string>;
  close(): Promise<void>;
}
