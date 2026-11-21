import type { ComponentInstanceId, SourceLocation } from "./component-identity.js";
import type { SerializedValue } from "./serialized-value.js";

export interface NamedHookState {
  index: number;
  name?: string;
  kind?: "useState" | "useReducer" | "useMemo" | "useRef" | "unknown";
  value: SerializedValue;
  source?: SourceLocation;
}

export interface StateAdapterSnapshot {
  adapter: string;
  value: SerializedValue;
  capturedAt: number;
}

export interface ComponentStateSnapshot {
  componentId: ComponentInstanceId;
  hooks?: NamedHookState[];
  relatedGlobalState?: StateAdapterSnapshot[];
  capturedAt: number;
}
