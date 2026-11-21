export type ServiceFailureCode =
  | "invalid-input"
  | "unauthenticated"
  | "forbidden"
  | "not-found"
  | "conflict"
  | "review-terminal"
  | "expired"
  | "limit-exceeded"
  | "cancelled"
  | "unavailable"
  | "commit-unknown"
  | "corrupt-storage";
/** Safe application failure; transport adapters own status/error mapping. */
export class ServerServiceError extends Error {
  constructor(
    readonly code: ServiceFailureCode,
    message: string = code,
  ) {
    super(message);
    this.name = "ServerServiceError";
  }
}
