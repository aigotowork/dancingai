/** @aiPurpose Define supplied CSS presentation and borrowed host effects without collection or DOM authority. */
export interface CssWorkspaceRow {
  readonly name: string; readonly value: string;
  /** Human-readable name projected from observed property usage, never prototype fixtures. */
  readonly label?: string;
  /** Observed matching regions, supplied by the original document owner. */
  readonly impact?: () => {dispose(): void}; readonly details?: readonly string[];
  readonly summaryHidden?: boolean;
  /** Candidate evidence only; never parsed from presentation details or assumed to win. */
  readonly declarations?: readonly {readonly property?: string; readonly value: string; readonly priority: '' | 'important'; readonly source: string; readonly properties?: readonly string[]; readonly references?: readonly {readonly property: string; readonly value: string}[]}[];
  readonly references?: readonly {readonly property: string; readonly value: string}[];
  readonly usedBy?: readonly string[];
  /** Priority already known for this exact inline longhand; stylesheet priority is not inferred. */
  readonly priority?: '' | 'important';
  /** False for a variable not resolved at the actual preview target. */
  readonly editable?: boolean;
}
export interface CssWorkspaceTheme {readonly id: string; readonly label: string; readonly value: string; readonly values: readonly string[]}
export interface CssWorkspaceGroup {readonly id: string; readonly label: string; readonly rows: readonly CssWorkspaceRow[]}
export interface CssWorkspaceObservation {
  readonly label: string;
  readonly groups: readonly CssWorkspaceGroup[];
  readonly gaps: readonly string[];
  /** Exact formatter output for this displayed observation; copying never rereads. */
  readonly text: string;
  readonly allText?: string;
  readonly themes?: readonly CssWorkspaceTheme[];
}
export type CssWorkspacePreviewResult={readonly changed:readonly string[];readonly preserved:readonly string[]};
export interface CssWorkspaceThemePreview extends Omit<CssWorkspacePreview, 'apply'> {
  apply(id: string, value: string): CssWorkspacePreviewResult | Promise<CssWorkspacePreviewResult>;
}
export interface CssWorkspacePreview {
  apply(values: readonly {property: string; value: string; priority?: '' | 'important'}[]): CssWorkspacePreviewResult | Promise<CssWorkspacePreviewResult>;
  reset(): CssWorkspacePreviewResult | Promise<CssWorkspacePreviewResult>;
  dispose(): CssWorkspacePreviewResult | Promise<CssWorkspacePreviewResult>;
}
export interface CssWorkspaceTarget {
  readonly key: string;
  readonly label: string;
  isCurrent(): boolean;
  read(): CssWorkspaceObservation | Promise<CssWorkspaceObservation>;
  /** Absent for native Runtime reads without an admitted local Element mutation port. */
  createPreview?(): CssWorkspacePreview;
}
export interface BrowserCssWorkspaceOptions {
  readonly container: HTMLElement;
  /** Let the embedding surface assign stable, instance-scoped DOM IDs. */
  identify?(element: Element, name: string, ...keys: string[]): void;
  isCurrent(): boolean;
  readPage(): CssWorkspaceObservation | Promise<CssWorkspaceObservation>;
  /** Optional original documentElement lease; page preview never targets a guessed element. */
  createPagePreview?(): CssWorkspacePreview;
  createPageThemePreview?(): CssWorkspaceThemePreview;
  copyText(text: string): Promise<void>;
  /** Freeze the currently filtered observation; true means accepted locally. */
  addContext?(observation: CssWorkspaceObservation): Promise<boolean>;
  /** Open the host-owned frozen-image disclosure for the actual selected subject. */
  screenshot?(): void;
  /** Host-owned exclusive pickers; selected results return through setTarget. */
  pickHtml?(): void | Promise<void>;
  pickRuntime?(): void | Promise<void>;
}
export interface BrowserCssWorkspace {
  /** Replacement invalidates reads and restores the previous target's owned preview. */
  setTarget(target?: CssWorkspaceTarget, options?: {activate?: boolean}): void;
  /** Preserve the selected object, displayed result and reversible preview. */
  setCompact(compact: boolean): void;
  /** Update available selection entry points without replacing results or previews. */
  setPickers(pickers: Pick<BrowserCssWorkspaceOptions, 'pickHtml' | 'pickRuntime'>): void;
  dispose(): void;
}
