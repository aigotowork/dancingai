/** Page-local CSS facts. Values are observations, never source edits or cascade attribution. */
export interface BrowserCssOptions {
  readonly document: Document;
  /** Must prove the original admitted Document is still current on every operation. */
  readonly isPagePermitted: () => boolean;
  readonly isToolUiTarget?: (element: Element) => boolean;
  /** May lower the fixed work/payload ceilings. Zero explicitly omits that work. */
  readonly limits?: Partial<CssLimits>;
}

export interface CssLimits {
  readonly tokens: number;
  readonly declarations: number;
  readonly elements: number;
  readonly stylesheets: number;
  readonly rules: number;
  readonly valueLength: number;
}

export interface CssDeclaration {
  readonly value: string;
  readonly priority: '' | 'important';
  readonly source: 'inline' | 'stylesheet';
  /** A readable hint, not a persistent selector identity or a winning cascade claim. */
  readonly selector?: string;
  readonly href?: string;
  readonly rulePath?: readonly number[];
  readonly conditions: readonly string[];
}

export interface CssPageToken {
  /** Custom-property spelling is case sensitive. */
  readonly name: string;
  /** Resolved on documentElement only; absent if not supplied there. */
  readonly rootValue?: string;
  readonly declarations: readonly CssDeclaration[];
  /** Bounded observed property usages; no claim of activity or cascade victory. */
  readonly usedBy: readonly string[];
}

export interface CssGap {
  readonly code: 'limit' | 'stylesheet-inaccessible' | 'shadow-excluded';
  readonly message: string;
  readonly href?: string;
}

export interface CssPageTokens {
  readonly kind: 'page-tokens';
  readonly capturedAt: string;
  readonly resolvedOn: 'document-element';
  readonly tokens: readonly CssPageToken[];
  readonly themes: readonly CssThemeSetting[];
  readonly gaps: readonly CssGap[];
}

/** Theme choices observed in simple page-owned root/body selectors, never guessed. */
export interface CssThemeSetting {
  readonly id: string;
  readonly target: 'root' | 'body';
  readonly attribute: string;
  readonly value: string;
  readonly values: readonly string[];
}
export interface CssThemeLease {
  apply(id: string, value: string): CssOverrideResult;
  reset(): CssOverrideResult;
  dispose(): CssOverrideResult;
}

export type CssStyleGroup = 'layout' | 'spacing' | 'typography' | 'colors' | 'background' | 'borders' | 'radius' | 'shadow' | 'motion';
export interface CssPropertyValue {readonly property: string; readonly value: string}
export interface CssElementStyles {
  readonly kind: 'element-styles';
  readonly capturedAt: string;
  readonly tagName: string;
  readonly groups: Readonly<Record<CssStyleGroup, readonly CssPropertyValue[]>>;
  /** Resolved at the supplied Element, independent of page declaration provenance. */
  readonly customProperties: readonly CssPropertyValue[];
  /** Readable declarations matching the selected Element; never claims cascade victory. */
  readonly declarations: readonly (CssDeclaration & {readonly property: string; readonly properties: readonly string[]; readonly references: readonly CssPropertyValue[]})[];
  readonly gaps: readonly CssGap[];
}

export interface CssOverride {
  /** One selected-profile longhand or an actual custom property; shorthands are rejected. */
  readonly property: string;
  readonly value: string;
  readonly priority?: '' | 'important';
}
export interface CssOverrideResult {
  readonly changed: readonly string[];
  /** Concurrent page edits kept during reset/dispose or a later apply. */
  readonly preserved: readonly string[];
}
export interface CssOverrideLease {
  /** Explicit transient inline writes on the original exact Element; validates the whole batch first. */
  apply(overrides: readonly CssOverride[]): CssOverrideResult;
  /** Restore owned values only while value and priority still equal the last applied value. */
  reset(): CssOverrideResult;
  /** Idempotent cleanup also works after permission withdrawal or target detachment. */
  dispose(): CssOverrideResult;
  readonly disposed: boolean;
}
