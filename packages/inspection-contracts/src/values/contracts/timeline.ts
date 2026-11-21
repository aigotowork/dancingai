import type { ComponentInstanceId } from "./component-identity.js";
import type { SerializedValue } from "./serialized-value.js";

export type TimelineRecordType =
  | "interaction"
  | "operation"
  | "state_snapshot"
  | "visual_snapshot"
  | "network"
  | "error"
  | "issue_created";

export interface TimelineRecord {
  id: string;
  type: TimelineRecordType;
  componentId?: ComponentInstanceId;
  timestamp: number;
  payload: SerializedValue;
}
