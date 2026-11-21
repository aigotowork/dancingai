/** @aiPurpose Style original shared Inspection scenes with an opt-in Workbench reading composition. */
export const ISSUE_WORKSPACE_STYLES = `
[data-dai-surface] .dai-history[data-presentation="workbench"] { font-size: 14px; line-height: 1.6; }
[data-dai-surface] .dai-history[data-presentation="workbench"] > details { margin-bottom: 16px; font-size: 12px; }
[data-dai-surface] .dai-history[data-presentation="workbench"] h3 { font-size: 14px; font-weight: 650; margin: 0 0 12px; }
[data-dai-surface] .dai-history[data-presentation="workbench"] .dai-history-columns { grid-template-columns: minmax(180px, .6fr) minmax(0, 3fr); gap: 20px; }
[data-dai-surface] .dai-history[data-presentation="workbench"] .dai-history-queue-detail { grid-template-columns: minmax(180px, .8fr) minmax(0, 1.5fr); gap: 20px; }
[data-dai-surface] .dai-history[data-presentation="workbench"] .dai-history-rows button { padding: 12px; border-radius: 8px; }
[data-dai-surface] .dai-history[data-presentation="workbench"] .dai-history-detail { background: var(--dai-color-surface); border: 1px solid var(--dai-color-border); padding: 20px; border-radius: 8px; }
[data-dai-surface] .dai-history[data-presentation="workbench"] .dai-history-detail .dai-issue-body { font-size: 16px; }
[data-dai-surface] .dai-history[data-presentation="workbench"] output { display: block; margin: 8px 0; font-size: 12px; color: var(--dai-color-muted); }
@media (max-width: 1100px) { [data-dai-surface] .dai-history[data-presentation="workbench"] .dai-history-columns { grid-template-columns: minmax(0, 1fr); } }
@media (max-width: 767px) { [data-dai-surface] .dai-history[data-presentation="workbench"] .dai-history-queue-detail { grid-template-columns: minmax(0, 1fr); } }

[data-dai-surface] .dai-issue-body { white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.7; }
[data-dai-surface] .dai-issue-rows strong, [data-dai-surface] .dai-history-rows strong { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }

[data-dai-surface] .dai-history, [data-dai-surface] .dai-history section { min-width: 0; overflow-wrap: anywhere; }
[data-dai-surface] .dai-history-columns { display: grid; grid-template-columns: minmax(190px, .65fr) minmax(0, 3fr); gap: var(--dai-space-3); }
[data-dai-surface] .dai-history-queue-detail { display: grid; grid-template-columns: minmax(180px, 1fr) minmax(0, 2fr); gap: var(--dai-space-3); }
[data-dai-surface] .dai-history-rows { list-style: none; margin: 8px 0; padding: 0; display: grid; gap: var(--dai-space-2); }
[data-dai-surface] .dai-history-rows button { display: grid; gap: var(--dai-space-1); width: 100%; padding: var(--dai-space-2); text-align: left; white-space: normal; overflow-wrap: anywhere; color: var(--dai-color-text); background: var(--dai-color-surface); border: 1px solid var(--dai-color-border); border-radius: var(--dai-radius); font: inherit; cursor: pointer; }
[data-dai-surface] .dai-history-rows button[aria-pressed="true"] { border-color: var(--dai-color-accent); background: var(--dai-color-surface-muted); }
[data-dai-surface] .dai-history-rows button:focus-visible { outline: 2px solid var(--dai-color-focus); }
[data-dai-surface] .dai-history fieldset { display: flex; flex-wrap: wrap; gap: var(--dai-space-2); border: 1px solid var(--dai-color-border); margin: 8px 0; }
[data-dai-surface] .dai-history label { display: grid; gap: var(--dai-space-1); min-width: 0; }
[data-dai-surface] .dai-history select { max-width: 100%; font: inherit; color: var(--dai-color-text); background: var(--dai-color-surface); border: 1px solid var(--dai-color-border); padding: 6px; }
[data-dai-surface] .dai-history [hidden] { display: none; }
@media (max-width: 1100px) { [data-dai-surface] .dai-history-columns { grid-template-columns: minmax(0, 1fr); } [data-dai-surface] .dai-history-scopes .dai-history-rows { grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); } }
@media (max-width: 760px) { [data-dai-surface] .dai-history-queue-detail { grid-template-columns: minmax(0, 1fr); } }
[data-dai-surface] .dai-history pre { max-width: 100%; white-space: pre-wrap; overflow-wrap: anywhere; }
[data-dai-surface] .dai-standalone-navigator__header p, [data-dai-surface] .dai-standalone-target p { color: var(--dai-color-muted); font-size: 10px; font-weight: 700; margin: 0 0 2px; text-transform: uppercase; }
[data-dai-surface] .dai-standalone-target { align-items: flex-start; background: var(--dai-color-surface); border-bottom: 1px solid var(--dai-color-border); display: flex; gap: var(--dai-space-3); justify-content: space-between; min-height: 88px; padding: 18px 20px; }
[data-dai-surface] .dai-standalone-target h2 { font-size: 18px; font-weight: 700; margin: 0; overflow-wrap: anywhere; }
[data-dai-surface] .dai-standalone-target span { color: var(--dai-color-muted); display: block; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; margin-top: 3px; overflow-wrap: anywhere; }
[data-dai-surface] .dai-standalone-detail { min-height: 0; padding: 24px 20px; }
[data-dai-surface] .dai-standalone-resource { color: var(--dai-color-muted); display: grid; font-size: 12px; gap: var(--dai-space-2); margin: var(--dai-space-2) 0; overflow-wrap: anywhere; padding: var(--dai-space-2); }
[data-dai-surface] .dai-standalone-resource p { margin: 0; }
[data-dai-surface] .dai-standalone-resource[data-state="error"] { background: var(--dai-color-negative-surface); border-left: 3px solid var(--dai-color-negative); color: var(--dai-color-negative); }
[data-dai-surface] .dai-standalone-resource[data-state="unavailable"], [data-dai-surface] .dai-standalone-notice { background: var(--dai-color-warning-surface); border-left: 3px solid var(--dai-color-warning); color: var(--dai-color-warning-text); }
[data-dai-surface] .dai-standalone-resource--workbench { align-items: center; background: var(--dai-color-surface); border: 1px solid var(--dai-color-border); border-radius: var(--dai-radius); grid-template-columns: auto minmax(0, 1fr); margin: 0; min-height: 82px; padding: var(--dai-space-3); }
[data-dai-surface] .dai-standalone-resource__mark { background: var(--dai-color-muted); border-radius: 50%; height: 8px; width: 8px; }
[data-dai-surface] .dai-standalone-resource--workbench[data-state="ready"] .dai-standalone-resource__mark { background: var(--dai-color-positive); }
[data-dai-surface] .dai-standalone-resource--workbench[data-state="loading"] .dai-standalone-resource__mark { background: var(--dai-standalone-accent); }
[data-dai-surface] .dai-standalone-resource--workbench[data-state="error"] .dai-standalone-resource__mark { background: var(--dai-color-negative); }
[data-dai-surface] .dai-standalone-feature-stack { display: grid; gap: var(--dai-space-3); min-width: 0; }
[data-dai-surface] .dai-standalone-section { border-bottom: 1px solid var(--dai-color-border); min-width: 0; padding: 0 0 var(--dai-space-3); }
[data-dai-surface] .dai-standalone-section:last-child { border-bottom: 0; }
[data-dai-surface] .dai-standalone-section > h3 { font-size: 13px; margin: 0 0 var(--dai-space-2); }
[data-dai-surface] .dai-standalone-section > p { color: var(--dai-color-muted); font-size: 12px; margin: 0 0 var(--dai-space-2); }
[data-dai-surface] .dai-standalone-feature-toolbar, [data-dai-surface] .dai-standalone-issue-toolbar { align-items: center; display: flex; flex-wrap: wrap; gap: var(--dai-space-2); justify-content: space-between; min-height: 36px; }
[data-dai-surface] .dai-standalone-feature-toolbar > *, [data-dai-surface] .dai-standalone-issue-toolbar > * { min-width: 0; overflow-wrap: anywhere; flex-shrink: 0; max-width: 100%; }
[data-dai-surface] .dai-standalone-feature-toolbar > span, [data-dai-surface] .dai-standalone-feature-toolbar > p { color: var(--dai-color-muted); font-size: 11px; margin: 0; }
[data-dai-surface] .dai-standalone-feature-toolbar > div, [data-dai-surface] .dai-standalone-issue-toolbar > div { align-items: center; display: flex; flex-wrap: wrap; gap: var(--dai-space-2); }
[data-dai-surface] .dai-standalone-facts, [data-dai-surface] .dai-standalone-style-list { display: grid; gap: 1px; grid-template-columns: repeat(2, minmax(0, 1fr)); margin: 0; }
[data-dai-surface] .dai-standalone-facts > div, [data-dai-surface] .dai-standalone-style-list > div { background: var(--dai-color-surface-muted); display: grid; gap: 3px; min-width: 0; padding: var(--dai-space-2); }
[data-dai-surface] .dai-standalone-facts dt, [data-dai-surface] .dai-standalone-style-list dt { color: var(--dai-color-muted); font-size: 10px; font-weight: 650; text-transform: uppercase; }
[data-dai-surface] .dai-standalone-facts dd, [data-dai-surface] .dai-standalone-style-list dd { font-size: 12px; margin: 0; overflow-wrap: anywhere; }
[data-dai-surface] .dai-standalone-muted { color: var(--dai-color-muted); font-size: 12px; }
[data-dai-surface] .dai-standalone-warning, [data-dai-surface] .dai-standalone-error, [data-dai-surface] .dai-standalone-progress { border-left: 3px solid var(--dai-color-warning); color: var(--dai-color-warning-text); font-size: 12px; margin: var(--dai-space-2) 0; padding: var(--dai-space-2); }
[data-dai-surface] .dai-standalone-error { background: var(--dai-color-negative-surface); border-left-color: var(--dai-color-negative); color: var(--dai-color-negative); }
[data-dai-surface] .dai-standalone-errors, [data-dai-surface] .dai-standalone-limitations { color: var(--dai-color-negative); font-size: 11px; margin: var(--dai-space-2) 0; padding-left: 20px; }
[data-dai-surface] .dai-standalone-traces, [data-dai-surface] .dai-standalone-changes, [data-dai-surface] .dai-standalone-issue-trace { list-style: none; margin: 0; padding: 0; }
[data-dai-surface] .dai-standalone-traces li, [data-dai-surface] .dai-standalone-issue-trace li { border-top: 1px solid var(--dai-color-border); display: grid; gap: 3px; padding: var(--dai-space-2) 0; }
[data-dai-surface] .dai-standalone-traces small, [data-dai-surface] .dai-standalone-issue-trace small { color: var(--dai-color-muted); font-size: 10px; }
[data-dai-surface] .dai-standalone-review > .dai-standalone-detail { display: grid; align-content: start; gap: var(--dai-space-3); }
[data-dai-surface] .dai-standalone-plan, [data-dai-surface] .dai-standalone-evidence-groups ul { display: grid; gap: 1px; list-style: none; margin: 0; padding: 0; }
[data-dai-surface] .dai-standalone-plan li, [data-dai-surface] .dai-standalone-evidence-groups li { align-items: center; background: var(--dai-color-surface-muted); display: flex; font-size: 11px; gap: var(--dai-space-2); justify-content: space-between; min-height: 36px; padding: var(--dai-space-2); }
[data-dai-surface] .dai-standalone-plan li small, [data-dai-surface] .dai-standalone-evidence-groups li small { color: var(--dai-color-muted); display: block; }
[data-dai-surface] [data-evidence-status="captured"], [data-dai-surface] [data-evidence-status="ready"] { color: var(--dai-color-positive); }
[data-dai-surface] [data-evidence-status="error"], [data-dai-surface] [data-evidence-status="unavailable"] { color: var(--dai-color-negative); }
[data-dai-surface] [data-evidence-status="limited"], [data-dai-surface] [data-evidence-status="unknown"] { color: var(--dai-color-warning-text); }
[data-dai-surface] .dai-standalone-evidence-groups { display: grid; gap: var(--dai-space-3); grid-template-columns: repeat(2, minmax(0, 1fr)); }
[data-dai-surface] .dai-standalone-evidence-groups h4 { font-size: 11px; margin: 0 0 var(--dai-space-1); text-transform: uppercase; }
[data-dai-surface] .dai-standalone-screenshot { margin: var(--dai-space-3) 0 0; }
[data-dai-surface] .dai-standalone-screenshot img { border: 1px solid var(--dai-color-border); display: block; height: auto; max-width: 100%; }
[data-dai-surface] .dai-standalone-screenshot figcaption { color: var(--dai-color-muted); font-size: 10px; margin-top: var(--dai-space-1); }
[data-dai-surface] .dai-standalone-issue-trace li { align-items: start; grid-template-columns: 140px minmax(0, 1fr); }
[data-dai-surface] .dai-standalone-issue-trace time { color: var(--dai-color-muted); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 10px; }
[data-dai-surface] .dai-issue-workbench { display: grid; grid-template-columns: minmax(288px, 350px) minmax(0, 1fr); gap: 20px; padding: 20px; font-size: 14px; }
[data-dai-surface] .dai-issue-workbench [hidden] { display: none; }
[data-dai-surface] .dai-issue-workbench__queue, [data-dai-surface] .dai-issue-workbench__detail { min-width: 0; }
[data-dai-surface] .dai-issue-queue { display: grid; gap: 12px; }
[data-dai-surface] .dai-issue-queue header, [data-dai-surface] .dai-issue-filters { display: flex; flex-wrap: wrap; gap: 8px; align-items: end; }
[data-dai-surface] .dai-issue-queue label { display: grid; gap: 6px; min-width: 0; }
[data-dai-surface] .dai-issue-queue input, [data-dai-surface] .dai-issue-queue select, [data-dai-surface] .dai-issue-workbench textarea { max-width: 100%; box-sizing: border-box; font: inherit; padding: 8px; border: 1px solid var(--dai-color-border); border-radius: 6px; color: var(--dai-color-text); background: var(--dai-color-surface); }
[data-dai-surface] .dai-issue-workbench textarea { display: block; width: 100%; }
[data-dai-surface] .dai-issue-rows { display: grid; gap: 6px; list-style: none; padding: 0; margin: 0; }
[data-dai-surface] .dai-issue-rows button { display: grid; gap: 8px; width: 100%; text-align: left; padding: 14px; border: 1px solid var(--dai-color-border); border-radius: 8px; background: var(--dai-color-surface); color: var(--dai-color-text); cursor: pointer; }
[data-dai-surface] .dai-issue-rows button[aria-current="true"] { border-color: var(--dai-color-accent); background: var(--dai-color-accent-soft); }
[data-dai-surface] .dai-issue-rows strong { font-size: 14px; font-weight: 600; }
[data-dai-surface] .dai-issue-rows span, [data-dai-surface] .dai-issue-rows small { font-size: 12px; }
[data-dai-surface] .dai-issue-workbench p, [data-dai-surface] .dai-issue-workbench strong, [data-dai-surface] .dai-issue-workbench small { overflow-wrap: anywhere; }
[data-dai-surface] .dai-issue-workbench__detail .dai-standalone-workbench__content { padding: 0; }
[data-dai-surface] .dai-issue-diagnostics { grid-column: 1 / -1; }
[data-dai-surface] .dai-issue-diagnostics summary { cursor: pointer; padding: 12px 0; }
[data-dai-surface] .dai-issue-outside { padding: 12px; border: 1px solid var(--dai-color-border); border-radius: 6px; margin-bottom: 12px; }
@media (max-width: 760px) { [data-dai-surface] .dai-issue-workbench { grid-template-columns: minmax(0, 1fr); padding: 12px; } }

[data-dai-surface] .dai-issue-reading { display: grid; gap: var(--dai-space-3); min-width: 0; }
[data-dai-surface] .dai-issue-coverage { display: flex; flex-wrap: wrap; gap: 6px 12px; color: var(--dai-color-muted); font-size: 12px; }
[data-dai-surface] .dai-issue-facts { width: 100%; border-collapse: collapse; table-layout: fixed; margin: 12px 0; }
[data-dai-surface] .dai-issue-facts caption { text-align: left; color: var(--dai-color-muted); font-size: 12px; padding-bottom: 8px; }
[data-dai-surface] .dai-issue-facts th, [data-dai-surface] .dai-issue-facts td { text-align: left; vertical-align: top; padding: 10px 6px; border-bottom: 1px solid var(--dai-color-border); overflow-wrap: anywhere; font-size: 13px; }
[data-dai-surface] .dai-issue-facts th:first-child { width: 34%; }
[data-dai-surface] .dai-issue-facts th:last-child { width: 72px; }
[data-dai-surface] .dai-issue-facts .dai-button { white-space: nowrap; min-width: 52px; padding-inline: 4px; }
[data-dai-surface] .dai-issue-facts thead { color: var(--dai-color-muted); }
[data-dai-surface] .dai-issue-source-list { display: flex; flex-wrap: wrap; gap: 8px; padding-block: 8px; }
[data-dai-surface] .dai-issue-raw-text, [data-dai-surface] .dai-issue-raw textarea { box-sizing: border-box; width: 100%; max-width: 100%; min-width: 0; resize: vertical; font: 12px/1.6 ui-monospace, monospace; color: var(--dai-color-text); background: var(--dai-color-surface-muted); border: 1px solid var(--dai-color-border); border-radius: var(--dai-radius); padding: 10px; white-space: pre-wrap; overflow-wrap: anywhere; }
[data-dai-surface] .dai-issue-slot { min-width: 0; overflow-wrap: anywhere; }
[data-dai-surface] .dai-issue-slot ul { padding-left: 20px; }
[data-dai-surface] .dai-issue-rows button, [data-dai-surface] .dai-issue-outside { border-radius: var(--dai-radius); }
@media (min-width: 768px) {
  [data-dai-surface] .dai-issue-workbench { height: 100%; min-height: 0; box-sizing: border-box; overflow: hidden; gap: 16px; }
  [data-dai-surface] .dai-issue-workbench__queue, [data-dai-surface] .dai-issue-workbench__detail { overflow: auto; min-height: 0; }
  [data-dai-surface] .dai-issue-workbench__detail .dai-standalone-target { position: sticky; top: 0; }
}
@media (max-width: 767px) {
  [data-dai-surface] .dai-issue-workbench { grid-template-columns: minmax(0, 1fr); padding: 12px; }
  [data-dai-surface] .dai-issue-facts th, [data-dai-surface] .dai-issue-facts td { font-size: 12px; padding: 8px 3px; }
  [data-dai-surface] .dai-issue-facts th:last-child { width: 60px; }
  [data-dai-surface] .dai-issue-reading .dai-button { min-height: 44px; }
  [data-dai-surface] .dai-issue-reading .dai-standalone-feature-toolbar { flex-direction: row; align-items: center; }
  [data-dai-surface] .dai-issue-reading .dai-standalone-feature-toolbar > span { flex: 1 1 100px; }
}
`;
