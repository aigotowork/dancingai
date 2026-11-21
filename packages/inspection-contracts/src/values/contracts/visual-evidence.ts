import type { ComponentInstanceId, SourceLocation } from "./component-identity.js";
import type { SerializedValue } from "./serialized-value.js";

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface VisualBox extends Rect {
  id: string;
  label?: string;
  visible: boolean;
}

export type VisualTarget =
  | { type: "component"; componentId: ComponentInstanceId }
  | { type: "region"; rect: Rect }
  | { type: "element"; elementId: string };

export interface StyleSource {
  type: "inline" | "class" | "tailwind" | "css-module" | "stylesheet" | "library" | "unknown";
  selector?: string;
  className?: string;
  declarations?: Record<string, string>;
  source?: SourceLocation;
}

export interface LayoutRelation {
  from: string;
  to: string;
  type: "above" | "below" | "left" | "right" | "contains" | "overlaps" | "aligned";
  distance?: number;
  delta?: number;
}

export interface VisualAnomaly {
  type:
    | "overflow"
    | "clipping"
    | "overlap"
    | "click-blocked"
    | "invisible"
    | "zero-size"
    | "alignment"
    | "spacing"
    | "responsive"
    | "contrast";
  severity: "suggestion" | "warning" | "error";
  message: string;
  elementIds: string[];
  evidence?: SerializedValue;
}

export interface VisualContext {
  target: VisualTarget;
  viewport: {
    width: number;
    height: number;
    deviceScaleFactor: number;
  };
  componentBox?: VisualBox;
  childBoxes?: VisualBox[];
  domBoxes?: VisualBox[];
  computedStyle?: Record<string, string>;
  styleSources?: StyleSource[];
  relations?: LayoutRelation[];
  anomalies?: VisualAnomaly[];
  screenshot?: string;
  capturedAt: number;
}
