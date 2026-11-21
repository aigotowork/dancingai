/** @aiPurpose Define explicit configuration and placement for current files without historical provider policy. */
import type {CurrentBytesStore, CurrentCollectionWriter, CurrentDocumentReader, CurrentDocumentWriter} from "../../model/model/index.js";

/** @aiPurpose Choose the new file carrier. @aiUsage Existing .markdown and .yml files retain their original address on update. */
export type FileFeedbackFormat = "auto" | "markdown" | "yaml";
/** @aiPurpose Separate a placement anchor from the record's business target. @aiUsage scope-directory uses the selected rule scope, or the workspace root. */
export type FileFeedbackPlacement = {
  base: "target-directory" | "scope-directory";
  directory: string;
  filename_prefix: string;
  format: FileFeedbackFormat;
  markdown_threshold?: number;
};
/** @aiPurpose Describe a filename convention for malformed-file diagnostics. @aiUsage Known Feedback schemas are discoverable anywhere in scan, regardless of these locations. */
export type FileFeedbackLocation = {directory: string; filename_prefix: string};
/** @aiPurpose Supply root-relative resource coverage compatible with xschema Scope. @aiUsage Placement does not narrow this scope or replace target filtering. */
export type FileFeedbackScope = {include: string[]; exclude: string[]; ignore: "standard" | "none"};
/** @aiPurpose Supply all host defaults explicitly without reading process environment or argv. @aiUsage cwd/root/config paths are absolute; runtime scan paths are workspace-relative. */
export type FileWorkspaceInput = {
  cwd: string;
  workspaceRoot?: string;
  configFile?: string | false;
  placement?: Partial<FileFeedbackPlacement>;
  scan?: {include: string[]; exclude: string[]; ignore?: "standard" | "none"};
};
/** @aiPurpose Retain one resolved root and effective creation/discovery policy. @aiUsage Obtain with resolveFileFeedbackWorkspace; resolve again to observe external configuration edits. */
export type FileFeedbackWorkspace = {
  readonly root: string;
  /** Original selected root spelling, for pure host path conversion (for example macOS /var versus /private/var). */
  readonly rootAlias?: string;
  readonly configFile?: string;
  readonly placement: FileFeedbackPlacement;
  readonly rules: readonly {scope: string; placement: FileFeedbackPlacement}[];
  readonly scan: FileFeedbackScope;
  readonly locations: readonly FileFeedbackLocation[];
};
/** @aiPurpose Bind the canonical Core reader/writer ports to ordinary files. @aiUsage No persistent resources or close method; await each operation under the host's single-writer discipline. */
export type FileFeedbackStore = CurrentDocumentReader & CurrentDocumentWriter & CurrentCollectionWriter & CurrentBytesStore;
/** @aiPurpose Choose an explicit creation anchor and single filename stem. @aiUsage directory is root-relative; this value contains no target inference. */
export type FileFeedbackAddressInput = {directory: string; name: string; content?: string; format?: FileFeedbackFormat};
/** @aiPurpose Place beside an existing record address without nesting its placement directory. @aiUsage The helper is pure and does not require the sibling to exist. */
export type FileFeedbackSiblingInput = {sibling: string; name: string; content?: string; format?: FileFeedbackFormat};

/** @aiPurpose Expose configuration/path failures without a fallback workspace. @aiUsage Inspect code/path for diagnostics; file I/O methods instead return Core CurrentResult values. */
export class FileFeedbackError extends Error {
  constructor(readonly code: string, message: string, readonly path?: string) {
    super(message);
    this.name = "FileFeedbackError";
  }
}
