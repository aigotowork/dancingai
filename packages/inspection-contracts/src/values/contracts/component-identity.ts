export interface SourceLocation {
  file: string;
  line: number;
  column?: number;
}

export interface DebugMeta {
  name?: string;
  role?: string;
  domain?: string;
  tags?: string[];
}

/** Transparent identities shared across compile-time definitions and mounted instances. */
export type ComponentUseSiteId = string;
export type ComponentInstanceId = string;

export interface DebugUseSiteDefinition {
  readonly useSiteId: ComponentUseSiteId;
  readonly displayName: string;
  readonly source: SourceLocation & { readonly column: number };
  readonly meta?: DebugMeta;
}

export interface DebugDefinitionSnapshot {
  readonly generation: number;
  readonly definitions: readonly DebugUseSiteDefinition[];
}

export interface ComponentFlags {
  hasDebugMeta?: boolean;
  hasState?: boolean;
  hasOperations?: boolean;
  hasError?: boolean;
  hasNetwork?: boolean;
  hasVisualWarning?: boolean;
}

export interface ComponentIndexRecord {
  id: ComponentInstanceId;
  /** Optional unique definition/key ancestry, separate from this mounted ID. */
  locator?: import("../component-locator.js").ComponentLocator;
  useSiteId: ComponentUseSiteId;
  displayName: string;
  meta?: DebugMeta;
  source?: SourceLocation;
  parentId?: ComponentInstanceId;
  childrenIds: ComponentInstanceId[];
  flags: ComponentFlags;
  lastSeenAt: number;
}
