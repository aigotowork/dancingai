import type { ComponentInstanceId, SourceLocation } from "./component-identity.js";

export type OperationSource = "ref" | "class-instance" | "controlled-props" | "adapter" | "ui";

export type OperationSafety = "read" | "local-state" | "network-read" | "mutation" | "dangerous";

export interface OperationParameterSchema {
  name: string;
  type: "string" | "number" | "boolean" | "object" | "array" | "unknown";
  required?: boolean;
  description?: string;
}

export interface ComponentOperation {
  id: string;
  componentId: ComponentInstanceId;
  name: string;
  source: OperationSource;
  safety: OperationSafety;
  description?: string;
  parameters?: OperationParameterSchema[];
  sourceLocation?: SourceLocation;
}
