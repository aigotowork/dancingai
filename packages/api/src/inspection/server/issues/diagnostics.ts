export type IssueCreateDiagnosticStage =
  | "runtime-create-result"
  | "storage-validation"
  | "storage-commit"
  | "stored-result-validation"
  | "unexpected";

export type IssueCreateDiagnosticCause =
  | "invalid-result"
  | "storage-read"
  | "storage-write"
  | "storage-parse"
  | "storage-rename"
  | "unexpected";

export interface IssueCreateFailureDiagnostic {
  kind: "issue-create-failure";
  timestamp: number;
  requestId: string;
  clientMutationId: string;
  sessionId: string;
  componentId?: string;
  storageMode: "volatile" | "persistent";
  stage: IssueCreateDiagnosticStage;
  cause: IssueCreateDiagnosticCause;
  storageCode?: string;
}

export type IssueCreateDiagnosticSink = (diagnostic: IssueCreateFailureDiagnostic) => void;

const DIAGNOSTIC_STRING_LIMIT = 256;
const STORAGE_DIAGNOSTIC_CODES = [
  "STORAGE_NOT_READY",
  "STORAGE_NOT_FOUND",
  "STORAGE_CORRUPT",
  "STORAGE_READ_FAILED",
  "STORAGE_WRITE_FAILED",
  "STORAGE_RENAME_FAILED",
  "STORAGE_RECOVERY_UNAVAILABLE",
  "STORAGE_DISPOSED",
] as const;

type DiagnosticStorageCode = (typeof STORAGE_DIAGNOSTIC_CODES)[number];

/** Internal typed boundary used to keep stage/cause assignment out of the RPC response path. */
export class IssueCreateDiagnosticError extends Error {
  readonly stage: IssueCreateDiagnosticStage;
  readonly causeCode: IssueCreateDiagnosticCause;
  readonly storageCode: DiagnosticStorageCode | undefined;

  constructor(
    stage: IssueCreateDiagnosticStage,
    causeCode: IssueCreateDiagnosticCause,
    storageCode?: DiagnosticStorageCode,
  ) {
    super("Issue create operation failed");
    this.name = "IssueCreateDiagnosticError";
    this.stage = stage;
    this.causeCode = causeCode;
    this.storageCode = storageCode;
  }
}

export function createIssueCreateDiagnosticError(
  stage: IssueCreateDiagnosticStage,
  cause: IssueCreateDiagnosticCause,
  storageCode?: string,
): IssueCreateDiagnosticError {
  return new IssueCreateDiagnosticError(stage, cause, allowStorageCode(storageCode));
}

export function emitIssueCreateDiagnostic(
  sink: IssueCreateDiagnosticSink | undefined,
  input: {
    requestId: string;
    clientMutationId: string;
    sessionId: string;
    componentId?: string;
    storageMode: "volatile" | "persistent";
    error: unknown;
  },
): void {
  if (sink === undefined) return;
  const error = input.error;
  const diagnosticError =
    error instanceof IssueCreateDiagnosticError
      ? error
      : new IssueCreateDiagnosticError("unexpected", "unexpected");
  const componentId = optionalBound(input.componentId);
  const diagnostic: IssueCreateFailureDiagnostic = {
    kind: "issue-create-failure",
    timestamp: Date.now(),
    requestId: bound(input.requestId),
    clientMutationId: bound(input.clientMutationId),
    sessionId: bound(input.sessionId),
    storageMode: input.storageMode,
    stage: diagnosticError.stage,
    cause: diagnosticError.causeCode,
    ...(componentId === undefined ? {} : { componentId }),
    ...(diagnosticError.storageCode === undefined
      ? {}
      : { storageCode: diagnosticError.storageCode }),
  };
  try {
    sink(diagnostic);
  } catch {
    // Diagnostics are strictly observational and cannot affect the RPC operation.
  }
}

export function mapIssueCreateStorageFailure(
  stage: IssueCreateDiagnosticStage,
  error: unknown,
): IssueCreateDiagnosticError {
  const storageCode =
    error && typeof error === "object" && "code" in error
      ? allowStorageCode((error as { code?: unknown }).code)
      : undefined;
  const cause: IssueCreateDiagnosticCause =
    storageCode === "STORAGE_CORRUPT"
      ? "storage-parse"
      : storageCode === "STORAGE_RENAME_FAILED"
        ? "storage-rename"
        : stage === "storage-validation"
          ? "storage-read"
          : stage === "storage-commit" || stage === "stored-result-validation"
            ? "storage-write"
            : "unexpected";
  return new IssueCreateDiagnosticError(stage, cause, storageCode);
}

function allowStorageCode(value: unknown): DiagnosticStorageCode | undefined {
  return typeof value === "string" &&
    STORAGE_DIAGNOSTIC_CODES.includes(value as DiagnosticStorageCode)
    ? (value as DiagnosticStorageCode)
    : undefined;
}

function bound(value: string): string {
  return value.slice(0, DIAGNOSTIC_STRING_LIMIT);
}

function optionalBound(value: string | undefined): string | undefined {
  return typeof value === "string" && value.length > 0 ? bound(value) : undefined;
}
