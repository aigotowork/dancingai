/** @aiPurpose Own bounded current component identity, source and explicit named-state observation. */
import type {
  ComponentFlags,
  ComponentSourceLocation,
  ComponentSummary,
  ComponentSummaryMeta,
  GetComponentStateResult,
} from "@dancingai/inspection-contracts/protocol";
import type { DevtoolsFailure, DevtoolsResource } from "../model.js";
export type DevtoolsComponentSource = Readonly<ComponentSourceLocation>;

export type DevtoolsComponentSummary = Omit<
  Readonly<ComponentSummary>,
  "flags" | "meta" | "source"
> & {
  readonly flags: Readonly<ComponentFlags>;
  readonly meta?: Omit<Readonly<ComponentSummaryMeta>, "tags"> & {
    readonly tags?: readonly string[];
  };
  readonly source?: DevtoolsComponentSource;
};

export interface DevtoolsComponentTree {
  readonly roots: readonly DevtoolsComponentSummary[];
  readonly capturedAt: number;
  readonly nextCursor?: string | null;
  readonly truncated: boolean;
}

export interface ComponentState {
  readonly componentTree: DevtoolsResource<DevtoolsComponentTree>;
  readonly componentChildren: Readonly<
    Record<string, DevtoolsResource<readonly DevtoolsComponentSummary[]>>
  >;
  readonly componentChildrenCursor?: Readonly<Record<string, string | null>>;
  readonly componentChildrenTruncated?: Readonly<Record<string, boolean>>;
  readonly selectedComponentId: string | null;
  readonly componentSummary: DevtoolsResource<DevtoolsComponentSummary>;
  readonly componentSource: DevtoolsResource<DevtoolsComponentSource | null>;
  readonly componentState: DevtoolsResource<Readonly<GetComponentStateResult>>;
}
export type ComponentAction =
  | { readonly type: "components.loading" }
  | {
      readonly type: "components.resolved";
      readonly componentTree: DevtoolsComponentTree;
      readonly append?: boolean;
    }
  | { readonly type: "components.failed"; readonly failure: DevtoolsFailure }
  | { readonly type: "component.children.loading"; readonly componentId: string }
  | {
      readonly type: "component.children.resolved";
      readonly componentId: string;
      readonly children: readonly DevtoolsComponentSummary[];
      readonly truncated?: boolean;
      readonly nextCursor?: string | null;
    }
  | {
      readonly type: "component.children.failed";
      readonly componentId: string;
      readonly failure: DevtoolsFailure;
    }
  | { readonly type: "component.selection.changed"; readonly componentId: string | null }
  | { readonly type: "component.summary.loading" }
  | { readonly type: "component.summary.resolved"; readonly component: DevtoolsComponentSummary }
  | { readonly type: "component.summary.failed"; readonly failure: DevtoolsFailure }
  | { readonly type: "component.source.loading" }
  | {
      readonly type: "component.source.resolved";
      readonly source: DevtoolsComponentSource | null;
    }
  | { readonly type: "component.source.failed"; readonly failure: DevtoolsFailure }
  | { readonly type: "component.state.loading" }
  | {
      readonly type: "component.state.resolved";
      readonly result: Readonly<GetComponentStateResult>;
    }
  | { readonly type: "component.state.failed"; readonly failure: DevtoolsFailure };
