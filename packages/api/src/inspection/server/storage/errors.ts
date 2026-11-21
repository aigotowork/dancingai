export type StorageErrorCode =
  | "STORAGE_NOT_READY"
  | "STORAGE_SCOPE_DENIED"
  | "STORAGE_NOT_FOUND"
  | "STORAGE_CORRUPT"
  | "STORAGE_READ_FAILED"
  | "STORAGE_WRITE_FAILED"
  | "STORAGE_RENAME_FAILED"
  | "STORAGE_RECOVERY_UNAVAILABLE"
  | "STORAGE_DISPOSED";

export class StorageError extends Error {
  readonly code: StorageErrorCode;

  constructor(code: StorageErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "StorageError";
    this.code = code;
  }
}
