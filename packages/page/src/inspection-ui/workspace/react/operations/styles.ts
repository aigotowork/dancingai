import {WORKSPACE_FORM_STYLES} from "../form-styles.js";
export const OPERATION_WORKSPACE_STYLES = WORKSPACE_FORM_STYLES + `
[data-dai-surface] .dai-standalone-operation-layout { align-items: start; display: grid; gap: var(--dai-space-3); grid-template-columns: minmax(180px, 0.32fr) minmax(0, 1fr); }
[data-dai-surface] .dai-standalone-operation-list { display: grid; gap: 2px; }
[data-dai-surface] .dai-standalone-operation-list button { align-items: center; background: transparent; border: 1px solid transparent; border-radius: 4px; color: var(--dai-color-text); cursor: pointer; display: flex; font: inherit; justify-content: space-between; min-height: 38px; padding: var(--dai-space-2); text-align: left; }
[data-dai-surface] .dai-standalone-operation-list button[aria-selected="true"] { background: var(--dai-color-accent-soft); border-color: var(--dai-color-accent-soft); box-shadow: inset 3px 0 0 var(--dai-standalone-accent); }
[data-dai-surface] .dai-standalone-operation-list small { color: var(--dai-color-muted); font-size: 10px; }
[data-dai-surface] .dai-standalone-operation-form { border-left: 1px solid var(--dai-color-border); min-width: 0; padding-left: var(--dai-space-3); }
[data-dai-surface] .dai-standalone-operation-form > header { align-items: start; display: flex; gap: var(--dai-space-2); justify-content: space-between; }
[data-dai-surface] .dai-standalone-operation-form h3 { font-size: 13px; margin: 0; }
[data-dai-surface] .dai-standalone-operation-form header p { color: var(--dai-color-muted); font-size: 11px; margin: 3px 0 var(--dai-space-2); }
@media (max-width: 760px) { [data-dai-surface] .dai-standalone-operation-layout { grid-template-columns: minmax(0, 1fr); } }
@media (max-width: 760px) { [data-dai-surface] .dai-standalone-operation-form { border-left: 0; border-top: 1px solid var(--dai-color-border); padding-left: 0; padding-top: var(--dai-space-3); } }
[data-dai-surface] .dai-standalone-terminal { border-left: 3px solid var(--dai-color-positive); margin-top: var(--dai-space-2); padding: var(--dai-space-2); }
[data-dai-surface] .dai-standalone-terminal p, [data-dai-surface] .dai-standalone-terminal small, [data-dai-surface] .dai-standalone-evidence { font-size: 11px; margin: 0 0 3px; overflow-wrap: anywhere; }
[data-dai-surface] .dai-standalone-traces li > div { display: flex; gap: var(--dai-space-2); justify-content: space-between; }
[data-dai-surface] .dai-standalone-traces li > div strong { min-width: 0; overflow-wrap: anywhere; }
[data-dai-surface] .dai-standalone-traces li > div span { flex-shrink: 0; }
`;
