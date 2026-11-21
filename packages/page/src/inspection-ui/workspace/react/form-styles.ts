export const WORKSPACE_FORM_STYLES = `
[data-dai-surface] .dai-standalone-field { display: grid; gap: var(--dai-space-1); margin: var(--dai-space-2) 0; }
[data-dai-surface] .dai-standalone-field > span { font-size: 11px; font-weight: 650; }
[data-dai-surface] .dai-standalone-field > span small { color: var(--dai-color-muted); float: right; font-weight: 400; }
[data-dai-surface] .dai-standalone-field input, [data-dai-surface] .dai-standalone-field select, [data-dai-surface] .dai-standalone-field textarea { background: var(--dai-color-surface); border: 1px solid var(--dai-color-border); border-radius: var(--dai-radius); color: var(--dai-color-text); font: inherit; font-size: 12px; min-height: 34px; padding: var(--dai-space-2); resize: vertical; width: 100%; }
[data-dai-surface] .dai-standalone-field em { color: var(--dai-color-negative); font-size: 10px; font-style: normal; }
[data-dai-surface] .dai-standalone-confirmation { background: var(--dai-color-warning-surface); border: 1px solid var(--dai-color-warning-border); color: var(--dai-color-warning-text); margin: var(--dai-space-2) 0; padding: var(--dai-space-3); }
[data-dai-surface] .dai-standalone-confirmation p { font-size: 12px; margin: 0 0 var(--dai-space-2); }
[data-dai-surface] .dai-standalone-confirmation > div, [data-dai-surface] .dai-standalone-form-actions, [data-dai-surface] .dai-standalone-completion > div { display: flex; flex-wrap: wrap; gap: var(--dai-space-2); }
@media (max-width: 760px) { [data-dai-surface] .dai-standalone-field input, [data-dai-surface] .dai-standalone-field select { min-height: 44px; } }
`;
