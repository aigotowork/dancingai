/** @aiPurpose Open bounded read-only historical copies without loading old providers, mutations or journals. */
import type {FeedbackHistoryReader, HistoryResult, OpenFeedbackHistory} from './contracts.js';
import {failure, fail, limits} from './format.js';
import {historyFiles} from './files.js';
import {filesystemSnapshot} from './filesystem.js';
import {sqliteSnapshot} from './sqlite.js';
import {createReader} from './reader.js';
export type * from './contracts.js';
/** @aiPurpose Pin one explicit original project and copy generation. @aiUsage Supply a trusted stable root; filesystem generations are immutable, SQLite must be closed and checkpointed. Opening performs only finite reads and closes SQLite before returning. Close the resulting reader after callers drain. */
export async function openFeedbackHistory(input: OpenFeedbackHistory): Promise<HistoryResult<FeedbackHistoryReader>> {
  try {
    input = structuredClone(input);
    if (!input.sourceId?.trim() || !input.projectId?.trim() || !['filesystem', 'sqlite'].includes(input.backend)) fail('invalid', 'History source, backend and original project are required.');
    const budget = limits(input.limits), files = await historyFiles(input.dataDirectory);
    const snapshot = await (input.backend === 'filesystem' ? filesystemSnapshot(files, input.projectId, budget) : sqliteSnapshot(files, input.projectId, budget));
    return {status: 'available', value: createReader(snapshot, input, files, budget)};
  } catch (error) { return failure(error); }
}
