/** @aiPurpose Define serializable operation and host projections; native contracts remain authoritative. */
import type { Route } from '@orpc/contract';
import type { ServiceMeta } from './metadata.js';

export type JSONSchema = {
  [key: string]: unknown;
  type?: string | readonly string[];
  properties?: Record<string, JSONSchema>;
  anyOf?: readonly JSONSchema[];
  oneOf?: readonly JSONSchema[];
  required?: readonly string[];
  description?: string;
  enum?: readonly unknown[];
  default?: unknown;
};

export type ProjectionDiagnostic = {
  operationId: string;
  severity: 'error' | 'warning';
  code: string;
  location: string;
  message: string;
};

export type OperationDescription = {
  id: string;
  path: readonly string[];
  metadata: ServiceMeta;
  route: Omit<Route, 'spec'>;
  inputSchema?: JSONSchema | undefined;
  outputSchema?: JSONSchema | undefined;
  errors: readonly {
    code: string;
    status?: number | undefined;
    message?: string | undefined;
    dataSchema?: JSONSchema | undefined;
  }[];
};

export type ContractDescription = {
  operations: readonly OperationDescription[];
  diagnostics: readonly ProjectionDiagnostic[];
};

export type CLICommandDescriptor = {
  operationId: string;
  path: readonly string[];
  command: readonly string[];
  description: string;
  inputSchema: JSONSchema;
  inputField?: string | undefined;
  outputSchema?: JSONSchema | undefined;
  arguments: NonNullable<Exclude<ServiceMeta['cli'], false>>['arguments'];
  effect: ServiceMeta['effect'];
  permissions: readonly string[];
};

