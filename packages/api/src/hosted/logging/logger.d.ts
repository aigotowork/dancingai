export interface HostedApiLogEvent {
  level: 'info' | 'warn' | 'error';
  event: string;
  stage?: string;
  requestId?: string;
  route?: string;
  method?: string;
  status?: number;
  durationMs?: number;
  outcome?: string;
  code?: string;
  errorType?: string;
  /** At most six known module-relative or node: source locations; no Error message or absolute root. */
  frames?: string[];
  projectCount?: number;
  portable?: boolean;
  port?: number;
  pendingRequests?: number;
  sockets?: number;
  reason?: string;
  hadError?: boolean;
  command?: string;
}
/** Synchronous callback. Exceptions from the sink are ignored. */
export type HostedApiLogger = (event: HostedApiLogEvent) => void;
export function createJsonLogger(options?: {component?: string; stdout?: {write(line: string): unknown}; stderr?: {write(line: string): unknown}}): HostedApiLogger;
export function safeErrorContext(error: unknown): Pick<HostedApiLogEvent, 'errorType' | 'code' | 'frames'>;
