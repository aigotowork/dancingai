/**
 * @aiPurpose Share semantic tokens and treatment without owning surface backgrounds or layout.
 * @aiUsage Compose after foundation and surface styles; concrete surfaces retain canvas and responsive grid rules.
 */
export const DAI_DESIGN_SYSTEM_STYLES = `
[data-dai-surface] {
  --dai-color-background: #f8f7f4;
  --dai-color-surface: #fffefa;
  --dai-color-surface-raised: #ffffff;
  --dai-color-border: #dcded4;
  --dai-color-border-strong: #a1a79a;
  --dai-color-text: #30372f;
  --dai-color-muted: #676b61;
  --dai-color-accent: #4d7a57;
  --dai-color-accent-soft: #e4efdf;
  --dai-color-positive: #3d7147;
  --dai-color-warning: #8a5a1b;
  --dai-color-negative: #a8433d;
  --dai-color-on-accent: #ffffff;
  --dai-color-surface-muted: #eeece5;
  --dai-color-accent-hover: #41694a;
  --dai-color-focus: #4d7a57;
  --dai-color-warning-surface: #fbf1da;
  --dai-color-warning-border: #ddc990;
  --dai-color-warning-text: #765019;
  --dai-color-negative-surface: #fceeea;
  --dai-color-negative-border: #e8c1b9;
  --dai-color-positive-surface: #eaf2e5;
  --dai-color-positive-border: #c7d9bd;
  --dai-radius: 6px;
  --dai-radius-sm: 4px;
  --dai-radius-overlay: 8px;
  --dai-space-1: 4px;
  --dai-space-2: 8px;
  --dai-space-3: 12px;
  --dai-space-4: 16px;
  --dai-space-5: 20px;
  --dai-space-6: 24px;
  --dai-shadow-panel: 0 1px 2px rgba(48, 55, 47, 0.04), 0 8px 24px rgba(48, 55, 47, 0.05);
  --dai-navigator-width: 272px;
  color: var(--dai-color-text);
}
[data-dai-surface] .dai-button { border-color: var(--dai-color-border-strong); border-radius: var(--dai-radius-sm); font-size: 12px; font-weight: 600; min-height: 34px; transition: background 120ms ease, border-color 120ms ease, box-shadow 120ms ease, transform 120ms ease; }
[data-dai-surface] .dai-button:hover:enabled { background: var(--dai-color-surface-raised); border-color: var(--dai-color-border-strong); box-shadow: 0 2px 5px rgba(48, 55, 47, 0.08); }
[data-dai-surface] .dai-button:active:enabled { transform: translateY(1px); }
[data-dai-surface] .dai-button--primary { background: var(--dai-color-accent); border-color: var(--dai-color-accent); color: var(--dai-color-on-accent); }
[data-dai-surface] .dai-button--primary:hover:enabled { background: var(--dai-color-accent-hover); border-color: var(--dai-color-accent-hover); }
[data-dai-surface] .dai-button--quiet { background: transparent; border-color: transparent; color: var(--dai-color-muted); }
[data-dai-surface] .dai-button--danger { color: var(--dai-color-negative); }
[data-dai-surface] .dai-badge { align-items: center; background: var(--dai-color-surface-muted); border: 1px solid var(--dai-color-border); border-radius: var(--dai-radius-sm); color: var(--dai-color-muted); display: inline-flex; font-size: 10px; font-weight: 700; gap: 5px; line-height: 1; padding: 5px 8px; text-transform: uppercase; letter-spacing: 0.04em; }
[data-dai-surface] .dai-badge--positive { background: var(--dai-color-positive-surface); border-color: var(--dai-color-positive-border); color: var(--dai-color-positive); }
[data-dai-surface] .dai-badge--warning { background: var(--dai-color-warning-surface); border-color: var(--dai-color-warning-border); color: var(--dai-color-warning); }
[data-dai-surface] .dai-badge--negative { background: var(--dai-color-negative-surface); border-color: var(--dai-color-negative-border); color: var(--dai-color-negative); }
[data-dai-surface] .dai-panel { background: var(--dai-color-surface); border: 1px solid var(--dai-color-border); border-radius: var(--dai-radius); box-shadow: var(--dai-shadow-panel); min-width: 0; }
[data-dai-surface] .dai-panel__header { align-items: flex-start; border-bottom: 1px solid var(--dai-color-border); display: flex; justify-content: space-between; padding: 14px 16px 11px; }
[data-dai-surface] .dai-panel__title { font-size: 13px; font-weight: 700; margin: 0; }
[data-dai-surface] .dai-panel__description { color: var(--dai-color-muted); font-size: 11px; margin: 3px 0 0; }
[data-dai-surface] .dai-panel__content { min-width: 0; padding: 14px 16px; }
[data-dai-surface] .dai-status { background: transparent; font-size: 11px; font-weight: 650; }
[data-dai-surface] .dai-standalone { background: var(--dai-color-background); }
[data-dai-surface] .dai-standalone-header { background: color-mix(in srgb, var(--dai-color-surface) 96%, transparent); box-shadow: 0 1px 0 var(--dai-color-border), 0 4px 14px rgba(48, 55, 47, 0.04); min-height: 72px; padding: 10px 16px; }
[data-dai-surface] .dai-standalone-brand__mark { background: var(--dai-color-text); border-radius: var(--dai-radius-sm); height: 32px; width: 32px; }
[data-dai-surface] .dai-standalone-brand h1 { letter-spacing: 0; }
[data-dai-surface] .dai-standalone-workspaces > div { background: var(--dai-color-surface-muted); border-color: var(--dai-color-border); border-radius: var(--dai-radius); }
[data-dai-surface] .dai-standalone-workspaces button[aria-selected="true"] { color: var(--dai-color-accent); }
[data-dai-surface] .dai-standalone-runtime select { border-radius: var(--dai-radius-sm); border-color: var(--dai-color-border-strong); }
[data-dai-surface] .dai-standalone-navigator { background: var(--dai-color-surface-muted); border-right-color: var(--dai-color-border); }
[data-dai-surface] .dai-standalone-navigator__header { min-height: 72px; padding: 14px 16px; }
[data-dai-surface] .dai-standalone-navigator__content { padding: 10px; }
[data-dai-surface] .dai-standalone-tree__item[data-selected="true"], [data-dai-surface] .dai-standalone-issue-list__item[data-selected="true"] { background: var(--dai-color-accent-soft); border-color: var(--dai-color-accent-soft); box-shadow: inset 3px 0 0 var(--dai-color-accent); }
[data-dai-surface] .dai-standalone-workbench { background: var(--dai-color-background); }
[data-dai-surface] .dai-standalone-target { background: var(--dai-color-surface); min-height: 98px; padding: 20px 24px; }
[data-dai-surface] .dai-standalone-target h2 { font-size: 20px; letter-spacing: -0.01em; }
[data-dai-surface] .dai-standalone-detail-navigation { background: var(--dai-color-surface); padding: 8px 24px; }
[data-dai-surface] .dai-standalone-detail { max-width: 1120px; padding: 22px 24px 40px; width: 100%; }
[data-dai-surface] .dai-standalone-section { background: var(--dai-color-surface); border: 1px solid var(--dai-color-border); border-radius: var(--dai-radius); box-shadow: var(--dai-shadow-panel); padding: 16px; }
[data-dai-surface] .dai-standalone-section + .dai-standalone-section { margin-top: 12px; }
[data-dai-surface] .dai-standalone-section > h3 { font-size: 12px; letter-spacing: 0.03em; text-transform: uppercase; }
[data-dai-surface] .dai-standalone-facts > div, [data-dai-surface] .dai-standalone-style-list > div, [data-dai-surface] .dai-standalone-plan li, [data-dai-surface] .dai-standalone-evidence-groups li { background: var(--dai-color-surface-muted); }
[data-dai-surface] .dai-standalone-values pre { background: var(--dai-color-surface-muted); border: 1px solid var(--dai-color-border); border-radius: var(--dai-radius-sm); }
@media (max-width: 760px) { [data-dai-surface] .dai-standalone-detail { padding: 14px 12px 28px; } [data-dai-surface] .dai-standalone-target { padding: 16px; } }
`;
