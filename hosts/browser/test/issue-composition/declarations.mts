/** Public emitted contracts with no private source aliases. */
import {createIssueWorkspaceReader,type IssueWorkspaceReaderOptions} from '@dancingai/inspection-workspace';
declare const options:IssueWorkspaceReaderOptions;
const reader=createIssueWorkspaceReader({...options,traceLimit:20,pageTraversal:'replace'});
await reader.commands.refreshIssues();
await reader.commands.loadMoreIssues();
await reader.commands.selectIssue('original_issue');
await reader.commands.refreshReviewContext();
reader.dispose();
