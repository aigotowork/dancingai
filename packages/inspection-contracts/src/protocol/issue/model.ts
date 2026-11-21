import type { ReferenceImage } from "../../values/index.js";
import type { ComponentSourceLocation } from "../component/query.js";
import type { EvidenceLimitation, EvidenceTarget, IssueEvidenceScope } from "../evidence.js";
import type { IssueEvidenceManifest } from "./evidence.js";
import type { TimelineEvent } from "./timeline.js";

export type IssueType = import("zod").infer<typeof import("../schema/review-issue.js").IssueTypeSchema>;
export type IssueSeverity = import("zod").infer<typeof import("../schema/review-issue.js").IssueSeveritySchema>;
export type IssueStatus = import("zod").infer<typeof import("../schema/review-issue.js").IssueStatusSchema>;
/** Page targets retain the original page anchor without inventing a component association. */
export type IssueRecordTarget = import("zod").infer<typeof import("../schema/review-issue.js").IssueRecordTargetSchema>;

export type IssueAnnotation = import("zod").infer<typeof import("../schema/review-issue.js").IssueAnnotationSchema>;

export type IssueComponentIdentity = import("zod").infer<typeof import("../schema/review-issue.js").IssueComponentIdentitySchema>;

export type IssueResolution = import("zod").infer<typeof import("../schema/review-issue.js").IssueResolutionSchema>;

export type IssueRecord = import("zod").infer<typeof import("../schema/review-issue.js").IssueRecordSchema>;

export type IssueSummary = import("zod").infer<typeof import("../schema/review-issue.js").IssueSummarySchema>;

export type IssueTrace = import("zod").infer<typeof import("../schema/review-issue.js").IssueTraceSchema>;

export const MAX_ISSUE_ANNOTATION_LENGTH = 4_096;
export const MAX_ISSUE_AUTHOR_LENGTH = 256;
export const MAX_ISSUE_NOTE_LENGTH = 2_048;
