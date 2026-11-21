/** @aiPurpose Declare shared local creation, directory selection and Agent handoff values. */
import type {CurrentAnnotationDraft, CurrentCommon, CurrentDocument, CurrentMetadata, CurrentRecord, FeedbackRef} from '../model/model/index.js';
import type {CurrentQueryOptions, CurrentQueryResponse, CurrentRead, FeedbackCoverage} from './contracts.js';
import type {Diagnostic} from '@icomment/xschema';

/** @aiPurpose Describe optional file encoding hints without depending on a concrete storage package. @aiUsage File bindings interpret these hints; bindings without file encoding may reject them. */
export type FeedbackRecordFormat = 'auto' | 'yaml' | 'markdown';
/** @aiPurpose Place and create one Annotation using the selected binding's placement policy. @aiUsage directory is a storage anchor independent of draft.target. Files may allocate a collection key or standalone carrier; SQLite allocates a logical key. The returned complete address identifies the record within this instance. */
export type CurrentFileAnnotationInput = {directory: string; draft: CurrentAnnotationDraft; format?: FeedbackRecordFormat; name?: string};
/** @aiPurpose Add one response to its original discussion without changing status. @aiUsage to is canonical; the binding selects the destination while the shared Service validates ancestry and reserves a root sequence. Failed creates may leave a sequence gap; inspect error.address and never retry unknown effects automatically. */
export type CurrentFileReplyInput = CurrentCommon & {to: string; content: string; outputs?: FeedbackRef[]; format?: FeedbackRecordFormat; name?: string};
/** @aiPurpose Select records by storage ownership, independently of target queries. @aiUsage Files select actual placement locations; SQLite selects logical namespaces. Recursive mode includes descendant owners. Limit follows ownership/schema selection and each result reports its actual observation scope. */
/** Exact current-page selection in the namespace of one portable Feedback service. */
export type PageAnchorSelection = {pageUrl: string; serverId: string; spaceId: string};
/** @aiPurpose Select the exact reported build before limiting annotations. @aiUsage Both service markers and project/build identity must match. */
export type SourceBuildSelection = {projectId: string; buildId: string; serverId: string; spaceId: string};
export type CurrentDirectoryQuery = CurrentQueryOptions & {directory: string; recursive?: boolean; schema?: CurrentMetadata['schema']; pageAnchor?: PageAnchorSelection; sourceBuild?: SourceBuildSelection;
  /** Prefer indexed discovery for this same directory scope. Exact reads still verify admitted candidates. */
  indexed?: boolean;
  /** Internal same-observation filter, evaluated while the parsed document is still owned by the reader. */
  admit?: (document: CurrentDocument) => boolean | Promise<boolean>};
/** @aiPurpose Describe one associated material and any readable current content. @aiUsage URI is data only; binary/unreadable files retain diagnostics instead of fabricated text. Resource descriptors may lead to another material. */
export type CurrentMaterial = {owner: string; field: string; ref: string; address?: string; uri?: string;
  state: 'record' | 'file' | 'blob' | 'directory' | 'external' | 'unavailable'; record?: CurrentRecord; content?: string; diagnostics: Diagnostic[]; coverage?: FeedbackCoverage};
/** @aiPurpose Keep original record observations separate from associated-material gaps. @aiUsage Material lookup collects no live evidence, fetches no URI and authorizes no embedded command. */
export type CurrentMaterials = {record: CurrentQueryResponse<CurrentRead>; items: CurrentMaterial[]; complete: boolean};
/** @aiPurpose Supply canonical identity and path basis to official command/UI recipe formatters. @aiUsage Pure handoff creation performs no read, write, clipboard or status effect. workspace is the selected absolute local root; address is root-relative. No application-specific command syntax is embedded. */
export type CurrentFileHandoff = {workspace: string; address: string; directory: string};
