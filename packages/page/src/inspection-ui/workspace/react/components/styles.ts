/** @aiPurpose Share component tree/state styling and independent reading layout. */
/** @aiPurpose Style shared component reading.
 * @aiUsage Compose with foundation and Issue workspace styles in the host-owned document lease. */
export const COMPONENT_WORKSPACE_STYLES = `
[data-dai-surface] .dai-standalone-tree__item { align-items: center; border: 1px solid transparent; border-radius: 4px; cursor: default; display: grid; gap: var(--dai-space-1); grid-template-columns: 28px minmax(0, 1fr) auto; min-height: 42px; padding: 3px var(--dai-space-1) 3px calc(4px + (var(--dai-tree-level) - 1) * 14px); }
[data-dai-surface] .dai-standalone-tree__item:hover { background: var(--dai-color-surface-raised); }
[data-dai-surface] .dai-standalone-tree__item[data-selected="true"] { background: var(--dai-color-accent-soft); border-color: var(--dai-color-accent-soft); box-shadow: inset 3px 0 0 var(--dai-standalone-accent); }
[data-dai-surface] .dai-standalone-tree__item:focus-visible { outline: 2px solid var(--dai-color-focus); outline-offset: -2px; }
[data-dai-surface] .dai-standalone-tree__expand { background: transparent; border-color: transparent; min-height: 28px; min-width: 28px; padding: 4px; }
[data-dai-surface] .dai-standalone-tree__expand svg { transition: transform 120ms ease; }
[data-dai-surface] .dai-standalone-tree__expand[data-expanded="true"] svg { transform: rotate(90deg); }
[data-dai-surface] .dai-standalone-tree__spacer { display: block; height: 28px; width: 28px; }
[data-dai-surface] .dai-standalone-tree__identity { display: grid; min-width: 0; }
[data-dai-surface] .dai-standalone-tree__identity strong { font-size: 12px; font-weight: 650; overflow-wrap: anywhere; }
[data-dai-surface] .dai-standalone-tree__identity small, [data-dai-surface] .dai-standalone-tree__state { color: var(--dai-color-muted); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 10px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
[data-dai-surface] .dai-standalone-tree__state { color: var(--dai-color-warning); }
[data-dai-surface] .dai-standalone-values { display: grid; margin: 0; }
[data-dai-surface] .dai-standalone-values > div { align-items: start; border-top: 1px solid var(--dai-color-border); display: grid; gap: var(--dai-space-3); grid-template-columns: minmax(120px, 0.35fr) minmax(0, 1fr); padding: var(--dai-space-2) 0; }
[data-dai-surface] .dai-standalone-values dt { font-size: 12px; font-weight: 650; }
[data-dai-surface] .dai-standalone-values dt span, [data-dai-surface] .dai-standalone-values small { color: var(--dai-color-muted); display: block; font-size: 10px; }
[data-dai-surface] .dai-standalone-values dd { margin: 0; min-width: 0; }
[data-dai-surface] .dai-standalone-values pre { background: var(--dai-color-surface-muted); font-size: 11px; margin: 0; max-height: 220px; overflow: auto; padding: var(--dai-space-2); white-space: pre-wrap; }
[data-dai-surface] .dai-standalone-code-line { font-size: 12px; overflow-wrap: anywhere; }
[data-dai-surface] .dai-standalone-tree {list-style:none;margin:0;padding:0;}
[data-dai-surface] .dai-component-workspace {display:grid;grid-template-columns:minmax(180px,.35fr) minmax(0,1fr);min-width:0;--dai-standalone-accent:var(--dai-color-accent);}
[data-dai-surface] .dai-component-workspace > * {min-width:0;}
[data-dai-surface] .dai-component-workspace[data-narrow="true"] {display:block;}
[data-dai-surface] .dai-component-workspace [hidden] {display:none;}
[data-dai-surface] .dai-component-workspace .dai-standalone-navigator__toolbar {display:flex;align-items:center;justify-content:space-between;}
[data-dai-surface] .dai-component-workspace .dai-component-tabs {display:flex;gap:8px;flex-wrap:wrap;padding:8px;}
@media(max-width:760px){[data-dai-surface] .dai-standalone-values > div {grid-template-columns:minmax(0,1fr);}[data-dai-surface] .dai-standalone-tree__item {min-height:44px;}}
`;
