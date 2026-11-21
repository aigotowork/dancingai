/** Compact Runtime reading uses the existing shared palette; only local spatial roles are defined here. */
export const runtimePresentationStyles = `
.dv-tool-panel[data-surface="runtime"],.dv-inspection-details:has(.dv-runtime-workspace),.dv-runtime-workspace,.dv-runtime-state,.dv-runtime-checks,.dv-runtime-operations{
 --dv-runtime-unit:4px;--dv-runtime-gap:8px;--dv-runtime-inset:10px;--dv-runtime-rule:1px;
 --dv-runtime-caption:var(--hui-font-caption);--dv-runtime-body-size:12px;--dv-runtime-heading:13px;
 --dv-runtime-value-column:34%;--dv-runtime-radius:var(--hui-radius);
 --dv-runtime-tree-height:26%;--dv-runtime-tree-min:96px;--dv-runtime-capture-max:34%;
 --dv-runtime-row-line:1.55;--dv-runtime-weight:600;--dv-runtime-focus:2px;
 --dv-runtime-control:28px;--dv-runtime-zero:0;--dv-runtime-fill:100%;
}
[data-surface="runtime"]:has(.dv-runtime-workspace) .dv-inspection-tree{flex:0 1 var(--dv-runtime-tree-height);min-height:var(--dv-runtime-tree-min)}
.dv-inspection-details:has(.dv-runtime-workspace){display:flex;flex-direction:column;overflow:hidden;padding:var(--dv-runtime-zero)}
.dv-inspection-details>.dv-runtime-selection{flex:none;min-width:var(--dv-runtime-zero);margin:var(--dv-runtime-zero);padding:var(--dv-runtime-unit) var(--dv-runtime-inset);border-bottom:var(--dv-runtime-rule) solid var(--hui-border);background:var(--hui-surface)}
.dv-inspection-details>.dv-runtime-selection h3{font-size:var(--dv-runtime-heading);font-weight:var(--dv-runtime-weight)}
.dv-runtime-workspace{display:flex;flex-direction:column;min-height:var(--dv-runtime-zero);min-width:var(--dv-runtime-zero);flex:1;overflow:hidden;font-size:var(--dv-runtime-body-size);line-height:var(--dv-runtime-row-line)}
.dv-runtime-task-switch{display:flex;flex:none;gap:var(--dv-runtime-unit);padding:var(--dv-runtime-unit) var(--dv-runtime-inset);border-bottom:var(--dv-runtime-rule) solid var(--hui-border);background:var(--hui-canvas)}
.dv-runtime-task-switch>.hui-button{flex:1;min-height:var(--dv-runtime-control);padding:var(--dv-runtime-unit) var(--dv-runtime-gap);font-size:var(--dv-runtime-body-size);border-color:transparent}
.dv-runtime-task-switch>.hui-button[aria-pressed="true"]{background:var(--hui-selected);color:var(--hui-accent);font-weight:var(--dv-runtime-weight)}
.dv-runtime-task-body{flex:1;min-height:var(--dv-runtime-zero);min-width:var(--dv-runtime-zero);overflow:auto;overscroll-behavior:contain;padding:var(--dv-runtime-gap) var(--dv-runtime-inset);scrollbar-gutter:stable}
.dv-runtime-section-heading{display:flex;align-items:center;flex-wrap:wrap;gap:var(--dv-runtime-unit);min-width:var(--dv-runtime-zero);margin-bottom:var(--dv-runtime-unit)}
.dv-inspection-details .dv-runtime-section-heading h3,.dv-runtime-section-heading h3{margin:var(--dv-runtime-zero);font-size:var(--dv-runtime-heading);font-weight:var(--dv-runtime-weight)}
.dv-runtime-section-heading .dv-runtime-freshness{margin-left:auto}
.dv-runtime-section-heading>.hui-icon-button{flex:none}
.dv-runtime-freshness{color:var(--hui-muted);font-size:var(--dv-runtime-caption);font-variant-numeric:tabular-nums;white-space:nowrap}
.dv-runtime-values{display:block;margin:var(--dv-runtime-unit) var(--dv-runtime-zero)}
.dv-runtime-value-row{display:grid;grid-template-columns:minmax(0,var(--dv-runtime-value-column)) minmax(0,1fr);gap:var(--dv-runtime-gap);padding:var(--dv-runtime-unit) var(--dv-runtime-zero);border-bottom:var(--dv-runtime-rule) solid var(--hui-border)}
.dv-runtime-value-row:last-child{border-bottom:none}
.dv-runtime-value-row>dt{font:var(--dv-runtime-caption)/var(--dv-runtime-row-line) var(--hui-mono);color:var(--hui-muted);overflow-wrap:anywhere}
.dv-runtime-value-row>dd{margin:var(--dv-runtime-zero);min-width:var(--dv-runtime-zero);overflow-wrap:anywhere}
.dv-runtime-scalar,.dv-runtime-marker code,.dv-runtime-object>summary code{font:var(--dv-runtime-caption)/var(--dv-runtime-row-line) var(--hui-mono);white-space:pre-wrap;overflow-wrap:anywhere;color:var(--hui-text)}
.dv-runtime-scalar[data-value-kind="boolean"],.dv-runtime-scalar[data-value-kind="number"]{color:var(--hui-accent)}
.dv-runtime-scalar[data-value-kind="null"],.dv-runtime-marker{color:var(--hui-muted)}
.dv-runtime-object>summary,.dv-runtime-raw>summary{cursor:pointer;min-height:var(--dv-runtime-control);align-content:center;color:var(--hui-muted);font-size:var(--dv-runtime-caption)}
.dv-runtime-object>summary{min-height:var(--dv-runtime-zero)}
.dv-runtime-object>.dv-runtime-values{padding-left:var(--dv-runtime-gap);border-left:var(--dv-runtime-rule) solid var(--hui-border)}
.dv-runtime-raw{margin-block:var(--dv-runtime-unit);min-width:var(--dv-runtime-zero)}
.dv-runtime-raw ul{padding-left:var(--dv-runtime-inset);margin:var(--dv-runtime-unit) var(--dv-runtime-zero);overflow-wrap:anywhere}
.dv-runtime-raw .dv-code{font-size:var(--dv-runtime-caption);padding:var(--dv-runtime-gap);border-radius:var(--dv-runtime-radius);background:var(--hui-canvas);color:var(--hui-text);white-space:pre-wrap;overflow-wrap:anywhere;max-width:var(--dv-runtime-fill);margin-block:var(--dv-runtime-unit)}
.dv-runtime-limitations{color:var(--hui-muted)}
.dv-runtime-content,.dv-runtime-state{border-top:var(--dv-runtime-rule) solid var(--hui-border);margin-top:var(--dv-runtime-gap);padding-top:var(--dv-runtime-gap)}
.dv-runtime-dom-root{background:var(--hui-canvas);border-radius:var(--dv-runtime-radius);padding:var(--dv-runtime-unit) var(--dv-runtime-gap);margin-block:var(--dv-runtime-unit)}
.dv-runtime-dom-identity{display:flex;align-items:baseline;flex-wrap:wrap;gap:var(--dv-runtime-gap);font-size:var(--dv-runtime-caption);color:var(--hui-muted)}
.dv-runtime-rendered-text{white-space:pre-wrap;overflow-wrap:anywhere;line-height:var(--dv-runtime-row-line)}
.dv-inspection-details:has(.dv-runtime-workspace)>.dv-inspection-copy{flex:none;max-height:var(--dv-runtime-capture-max);overflow:auto;overscroll-behavior:contain;padding:var(--dv-runtime-unit) var(--dv-runtime-inset);border-top:var(--dv-runtime-rule) solid var(--hui-border);background:var(--hui-canvas)}
.dv-inspection-details:has(.dv-runtime-workspace)>.dv-inspection-copy .dv-inspection-actions{justify-content:flex-start;padding:var(--dv-runtime-zero);gap:var(--dv-runtime-unit)}
.dv-inspection-details:has(.dv-runtime-workspace)>.dv-inspection-copy .hui-button{min-height:var(--dv-runtime-control);padding:var(--dv-runtime-unit) var(--dv-runtime-gap);font-size:var(--dv-runtime-caption)}
.dv-inspection-details:has(.dv-runtime-workspace)>p[role="status"]{flex:none;margin:var(--dv-runtime-unit) var(--dv-runtime-inset);font-size:var(--dv-runtime-caption);overflow-wrap:anywhere}
.dv-runtime-checks .hui-button,.dv-runtime-operations .hui-button{min-height:var(--dv-runtime-control);padding:var(--dv-runtime-unit) var(--dv-runtime-gap);font-size:var(--dv-runtime-body-size)}
.dv-runtime-check-actions{display:flex;flex-wrap:wrap;gap:var(--dv-runtime-unit);margin-block:var(--dv-runtime-unit)}
.dv-runtime-check-actions>.hui-button{flex:1}
.dv-runtime-empty{padding:var(--dv-runtime-gap) var(--dv-runtime-zero);color:var(--hui-muted)}
.dv-runtime-severity-summary{display:flex;flex-wrap:wrap;gap:var(--dv-runtime-unit);margin-block:var(--dv-runtime-unit)}
.dv-runtime-severity-summary>span{display:inline-flex;gap:var(--dv-runtime-unit);padding:var(--dv-runtime-zero) var(--dv-runtime-unit);border-radius:var(--dv-runtime-radius);background:var(--hui-canvas);font-size:var(--dv-runtime-caption)}
.dv-runtime-severity-summary [data-severity="critical"],.dv-runtime-severity-summary [data-severity="serious"]{color:var(--hui-danger)}
.dv-runtime-group-label{font-size:var(--dv-runtime-caption);font-weight:var(--dv-runtime-weight);color:var(--hui-muted);margin:var(--dv-runtime-gap) var(--dv-runtime-zero) var(--dv-runtime-unit)}
.dv-runtime-finding,.dv-runtime-operation,.dv-runtime-trace{border-block-start:var(--dv-runtime-rule) solid var(--hui-border);padding-block:var(--dv-runtime-gap);min-width:var(--dv-runtime-zero)}
.dv-runtime-finding>strong,.dv-runtime-operation>strong{font-size:var(--dv-runtime-heading)}
.dv-runtime-finding-meta,.dv-runtime-finding-actions{display:flex;align-items:center;flex-wrap:wrap;gap:var(--dv-runtime-gap);color:var(--hui-muted);font-size:var(--dv-runtime-caption)}
.dv-runtime-finding-meta>code{overflow-wrap:anywhere}
.dv-runtime-finding-actions{justify-content:space-between}
.dv-runtime-finding-target .hui-button{max-width:var(--dv-runtime-fill);white-space:normal;text-align:left;justify-content:flex-start;overflow-wrap:anywhere}
.dv-runtime-confirmation{padding:var(--dv-runtime-gap);border:var(--dv-runtime-rule) solid var(--hui-border);border-radius:var(--dv-runtime-radius);background:var(--hui-canvas);margin-block:var(--dv-runtime-gap)}
.dv-runtime-checks .dv-field,.dv-runtime-operations .dv-field{margin-block:var(--dv-runtime-unit);min-width:var(--dv-runtime-zero)}
.dv-runtime-checks .hui-input,.dv-runtime-checks .hui-select,.dv-runtime-operations .hui-input,.dv-runtime-operations .hui-select{min-width:var(--dv-runtime-zero);width:var(--dv-runtime-fill);font-size:var(--dv-runtime-body-size)}
.dv-runtime-task-body :focus-visible{outline:var(--dv-runtime-focus) solid var(--hui-accent);outline-offset:var(--dv-runtime-rule)}
.dv-studio-reader:has(>.dv-runtime-workspace){display:flex;flex-direction:column;overflow:hidden;padding:0}
.dv-runtime-workspace{--dv-runtime-detail-width:520px;--dv-runtime-detail-height:58dvh;--dv-runtime-preview-height:72px;--dv-runtime-icon:14px;--dv-runtime-accent-weight:650}
.dv-runtime-task-switch{gap:var(--dv-runtime-unit);padding:var(--dv-runtime-unit) var(--dv-runtime-inset);background:var(--hui-surface)}
.dv-runtime-task-switch>.hui-button{display:inline-flex;align-items:center;justify-content:center;gap:var(--dv-runtime-unit);border:var(--dv-runtime-rule) solid transparent;border-radius:var(--dv-runtime-radius);font-size:var(--dv-runtime-caption)}
.dv-runtime-task-switch>.hui-button svg{width:var(--dv-runtime-icon);height:var(--dv-runtime-icon)}
.dv-runtime-task-switch>.hui-button[aria-selected=true]{border-color:var(--hui-accent)}
.dv-runtime-task-body>.dv-section,.dv-runtime-task-body .dv-section{padding:0;margin:0;border:0}
.dv-runtime-task-body .dv-runtime-section-heading{margin:0 0 var(--dv-runtime-gap);min-height:var(--dv-runtime-control)}
.dv-runtime-task-body .dv-runtime-section-heading>h3{color:var(--hui-text);font-size:var(--dv-runtime-body-size);font-weight:var(--dv-runtime-accent-weight)}
.dv-runtime-section-heading>h3:first-child{margin-right:auto}
.dv-runtime-value-row{align-items:center;min-height:var(--dv-runtime-control)}
.dv-runtime-value-row>dt{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dv-runtime-value-row>dd{overflow:hidden}
.dv-runtime-value-row .dv-runtime-scalar{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dv-runtime-disclosure .hui-detail-trigger{display:flex;align-items:center;gap:var(--dv-runtime-unit);width:100%;min-width:0;min-height:var(--dv-runtime-control);border:0;border-radius:var(--dv-runtime-radius);padding:var(--dv-runtime-unit) var(--dv-runtime-gap);background:var(--hui-canvas);color:var(--hui-muted);text-align:left;font:var(--dv-runtime-caption)/var(--dv-runtime-row-line) var(--hui-font);cursor:pointer}
.dv-runtime-disclosure .hui-detail-trigger:hover{background:var(--hui-selected);color:var(--hui-accent)}
.dv-runtime-disclosure .hui-detail-trigger>svg{width:var(--dv-runtime-icon);height:var(--dv-runtime-icon);flex:none}
.dv-runtime-disclosure .hui-detail-trigger>svg:last-child{margin-left:auto}
.dv-runtime-disclosure .hui-detail-trigger :is(code,span){min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dv-runtime-object .dv-runtime-disclosure .hui-detail-trigger{padding:0;background:none}
.dv-runtime-disclosure{min-width:0;margin-block:var(--dv-runtime-unit)}
.dv-runtime-detail-dialog{width:min(var(--dv-runtime-detail-width,520px),calc(100vw - 24px));max-height:var(--dv-runtime-detail-height,58dvh)}
.dv-runtime-detail-dialog .hui-dialog-body{overflow:auto;min-width:0}
.dv-runtime-detail-dialog .dv-code{white-space:pre-wrap;overflow-wrap:anywhere;font:var(--dv-runtime-caption,11px)/var(--dv-runtime-row-line,1.55) var(--hui-mono);margin:0}
.dv-runtime-rendered-text{max-height:var(--dv-runtime-preview-height);overflow:auto;margin-block:var(--dv-runtime-unit)}
.dv-runtime-task-body .dv-runtime-content,.dv-runtime-task-body .dv-runtime-state{margin-top:var(--dv-runtime-inset);padding-top:var(--dv-runtime-gap);border-top:var(--dv-runtime-rule) solid var(--hui-border)}
.dv-runtime-dom-identity{margin:0}
.dv-runtime-operation{position:relative}
.dv-runtime-operation>.hui-button{max-width:70%;justify-content:flex-start;font-family:var(--hui-mono)}
.dv-runtime-operation-kind{float:right;color:var(--hui-muted);font-size:var(--dv-runtime-caption);background:var(--hui-canvas);padding:var(--dv-runtime-unit);border-radius:var(--dv-runtime-radius)}
.dv-runtime-operation-kind[data-safety=dangerous],.dv-runtime-operation-kind[data-safety=mutation]{color:var(--hui-warning)}
.dv-runtime-empty{display:grid;justify-items:center;gap:var(--dv-runtime-unit);padding:var(--dv-runtime-inset);border:var(--dv-runtime-rule) dashed var(--hui-border);border-radius:var(--dv-runtime-radius);margin-block:var(--dv-runtime-gap);font-size:var(--dv-runtime-caption)}
.dv-runtime-empty strong{font-weight:var(--dv-runtime-weight);color:var(--hui-text)}
`;
