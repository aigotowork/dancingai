/** @aiPurpose Share the original evidence list styles with visual and Adapter consumers. */
/** @aiPurpose Supply layout for shared evidence panels. @aiUsage Compose with the public foundation and ISSUE_WORKSPACE_STYLES. */
export const VISUAL_WORKSPACE_STYLES = `
[data-dai-surface] .dai-standalone-table-wrap { overflow-x: auto; }
[data-dai-surface] .dai-standalone-table-wrap table { border-collapse: collapse; font-size: 11px; min-width: 520px; width: 100%; }
[data-dai-surface] .dai-standalone-table-wrap th, [data-dai-surface] .dai-standalone-table-wrap td { border-bottom: 1px solid var(--dai-color-border); padding: var(--dai-space-2); text-align: left; }
[data-dai-surface] .dai-standalone-repeated-list article > header { align-items: start; display: flex; gap: var(--dai-space-2); justify-content: space-between; }
[data-dai-surface] .dai-standalone-repeated-list h3 { font-size: 13px; margin: 0; }
[data-dai-surface] .dai-standalone-repeated-list header p { color: var(--dai-color-muted); font-size: 11px; margin: 3px 0 var(--dai-space-2); }
[data-dai-surface] .dai-standalone-source-list, [data-dai-surface] .dai-standalone-repeated-list { display: grid; gap: var(--dai-space-2); }
[data-dai-surface] .dai-standalone-source-list article, [data-dai-surface] .dai-standalone-repeated-list article { border: 1px solid var(--dai-color-border); border-radius: var(--dai-radius); padding: var(--dai-space-3); }
[data-dai-surface] .dai-standalone-source-list article[data-provenance="unresolved"] { border-left: 3px solid var(--dai-color-warning); }
[data-dai-surface] .dai-standalone-source-list p, [data-dai-surface] .dai-standalone-repeated-list article > p, [data-dai-surface] .dai-standalone-repeated-list article > small { color: var(--dai-color-muted); font-size: 11px; margin: var(--dai-space-1) 0; }
`;
