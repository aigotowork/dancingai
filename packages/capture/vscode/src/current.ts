/** @aiPurpose Publish current selection, quote and Git acquisition independently of the historical desktop host. */
export {readEditorSelection, checkOriginalSelection} from './selection.js';
export type {VscodeSelection} from './selection.js';
export {readEditorTextQuote} from './text-quote.js';
export type {EditorTextQuote} from './text-quote.js';
export {createVscodeGitComparison} from './git-comparison.js';
export type {GitComparisonRequest, GitSideRequest, GitComparison, GitSelection, GitHunk, GitFrozenSide, VscodeGitComparison} from './git-comparison.js';
import type * as Vscode from 'vscode';
export type VscodeContext = Vscode.ExtensionContext;
