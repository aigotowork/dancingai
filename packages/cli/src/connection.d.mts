export function connectionOptions(values: Record<string, string | boolean | undefined>, env?: NodeJS.ProcessEnv,
  local?: Record<string, unknown> | (() => Promise<Record<string, unknown>>)): Promise<Record<string, unknown>>;
