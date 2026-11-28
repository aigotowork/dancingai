/** @aiPurpose Use shared semantic tokens inside the shadow-scoped page surface; local rules own only page tool layout. */
import {pageLayoutMetrics} from "./layouts/metrics.js";
import { panelLayoutStyles } from "./layouts/styles.js";
export const styles = `
${panelLayoutStyles}
${pageLayoutMetrics}
:host{all:initial;}
*{box-sizing:border-box;}
[hidden]{display:none!important;}
 .dv-shell{--blue:var(--hui-accent);--ink:var(--hui-text);--muted:var(--hui-muted);--line:var(--hui-border);--soft:var(--hui-canvas);font:var(--hui-font-control)/1.5 var(--hui-font);color:var(--ink);position:fixed;top:var(--dv-top);width:var(--dv-shell-width);max-width:calc(100vw - var(--dv-shell-viewport-clearance));pointer-events:auto;filter:var(--dv-shell-filter);transition:var(--dv-shell-transition);isolation:isolate;}
 .dv-right{right:var(--dv-shell-right-inset);}
.dv-left{left:var(--dv-shell-left-inset);}
.dv-peek{opacity:.16;}
:is(.dv-shell,.frame-panel) button,:is(.dv-shell,.frame-panel) input,:is(.dv-shell,.frame-panel) textarea,:is(.dv-shell,.frame-panel) select{font:inherit;}
:is(.dv-shell,.frame-panel) button{display:inline-flex;justify-content:center;align-items:center;gap:var(--hui-space-dense);min-height:var(--dv-control-min-height);padding:var(--hui-space-small) var(--hui-space-medium);border:var(--hui-hairline) solid var(--line);border-radius:var(--dv-control-radius);background:var(--hui-surface);color:var(--ink);cursor:pointer;line-height:1.3;max-width:100%;overflow-wrap:anywhere;}
:is(.dv-shell,.frame-panel) button:hover{border-color:var(--hui-accent);background:var(--hui-hover);}
:is(.dv-shell,.frame-panel) button:disabled{opacity:.45;cursor:not-allowed;}
:is(.dv-shell,.frame-panel) button:focus-visible,:is(.dv-shell,.frame-panel) input:focus-visible,:is(.dv-shell,.frame-panel) textarea:focus-visible,:is(.dv-shell,.frame-panel) select:focus-visible,:is(.dv-shell,.frame-panel) summary:focus-visible,:is(.dv-shell,.frame-panel) a:focus-visible{outline:var(--hui-focus-width) solid var(--hui-focus);outline-offset:var(--hui-focus-offset);}
:is(.dv-shell,.frame-panel) button svg{flex-shrink:0;}
:is(.dv-shell,.frame-panel) input,:is(.dv-shell,.frame-panel) select,:is(.dv-shell,.frame-panel) textarea{max-width:100%;border:var(--hui-hairline) solid var(--hui-input-border);background:var(--hui-surface);color:var(--ink);border-radius:var(--dv-control-radius);padding:var(--hui-space-control);min-height:var(--dv-control-min-height);}
:is(.dv-shell,.frame-panel) input[type=checkbox]{width:var(--dv-checkbox-size);height:var(--dv-checkbox-size);min-height:var(--dv-checkbox-size);accent-color:var(--blue);}
:is(.dv-shell,.frame-panel) label:has(input[type=checkbox]){min-height:var(--dv-control-min-height);}
:is(.dv-shell,.frame-panel) textarea{resize:vertical;width:100%;line-height:1.7;min-height:var(--dv-textarea-min-height);}
p{margin:var(--hui-space-small) 0;}
h2{font-size:var(--hui-font-dialog-title);line-height:1.4;margin:var(--hui-space-medium) 0 var(--hui-space-small);}
h3{font-size:var(--hui-font-body);margin:var(--hui-space-medium) 0 var(--hui-space-small);}
small{font-size:var(--hui-font-caption);}
a{color:var(--blue);overflow-wrap:anywhere;}
pre,code{font:var(--hui-font-caption)/1.7 var(--hui-mono);}
pre{overflow:auto;max-height:var(--dv-pre-max-height);padding:var(--hui-space-medium);border-radius:var(--dv-pre-border-radius);background:var(--hui-canvas);white-space:pre-wrap;overflow-wrap:anywhere;}
:is(.dv-shell,.frame-panel) details>summary{cursor:pointer;min-height:var(--dv-control-min-height);align-content:center;}
summary{overflow-wrap:anywhere;}
img{max-width:100%;height:auto;}
dl{margin:var(--hui-space-small) 0;}
dt{font-weight:500;}
dd{margin:0;overflow-wrap:anywhere;}
fieldset{border:var(--hui-hairline) solid var(--line);border-radius:var(--dv-fieldset-border-radius);min-width:0;}
legend{font-weight:600;}
table{border-collapse:collapse;width:100%;font-size:var(--hui-font-meta);}
th,td{padding:var(--hui-space-small);text-align:left;border-bottom:var(--hui-hairline) solid var(--line);overflow-wrap:anywhere;}
ul,ol{padding-left:var(--dv-ul-ol-padding-left);}
.dv-sr{position:absolute;width:var(--dv-sr-size);height:var(--dv-sr-size);overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;}
.dv-toolbar{flex-shrink:0;display:flex;align-items:center;gap:var(--hui-space-micro);height:var(--dv-toolbar-height);padding:var(--hui-space-dense) var(--hui-space-small);background:var(--hui-surface);color:var(--hui-text);border:var(--hui-hairline) solid var(--hui-border);border-radius:var(--dv-toolbar-top-radius) var(--dv-toolbar-top-radius) 0 0;}
.dv-collapsed .dv-toolbar{border-radius:var(--dv-toolbar-border-radius);}
.dv-toolbar button{color:var(--hui-text);background:transparent;border-color:transparent;padding:var(--hui-space-small);flex-shrink:0;}
.dv-toolbar button:hover{background:var(--hui-canvas);}
.dv-toolbar button[aria-pressed=true]{background:var(--dv-toolbar-pressed-background);box-shadow:var(--dv-toolbar-pressed-shadow);}
.dv-toolbar .dv-brand{gap:var(--dv-brand-gap);padding:var(--hui-space-tight);}
.dv-brand strong{font-size:var(--dv-brand-font-size);font-weight:650;letter-spacing:var(--dv-brand-letter-spacing);}
.dv-brand strong span{font-weight:400;opacity:.75;}
.dv-logo{display:inline-grid;place-content:center;width:var(--dv-logo-width);height:var(--dv-logo-height);font-size:var(--dv-logo-font-size);font-weight:800;line-height:1;border:var(--dv-logo-border);border-radius:var(--dv-logo-leading-radius) var(--dv-logo-top-radius) var(--dv-logo-trailing-radius) var(--dv-logo-trailing-radius);}
.dv-drag{cursor:grab;touch-action:none;}
.dv-toolbar-spacer{flex:1;}
.dv-toolbar .dv-compose>span{display:none;}
.dv-icon{width:var(--dv-icon-control-size);min-width:var(--dv-icon-control-size);padding:var(--hui-space-small);border-color:transparent;background:transparent;}
.dv-toolbar .dv-status-button{min-width:var(--dv-status-button-min-width);padding:var(--dv-status-button-padding);}
.dv-dot{display:inline-block;width:var(--dv-dot-width);height:var(--dv-dot-height);border-radius:50%;box-shadow:var(--dv-dot-box-shadow);flex-shrink:0;}
.dv-green{background:var(--hui-success);}
.dv-yellow{background:var(--hui-warning);}
.dv-red{background:var(--hui-danger);}
.dv-object{background:var(--hui-canvas);padding:var(--hui-space-small) var(--hui-space-large) var(--hui-space-medium);border-bottom:var(--hui-hairline) solid var(--hui-border);flex-shrink:0;overflow:auto;}
.dv-object .dv-row{min-height:var(--dv-row-min-height);}
.dv-object .dv-icon{min-height:var(--dv-icon-control-size);height:var(--dv-icon-control-size);}
.dv-eyebrow{font-size:var(--hui-font-overline);letter-spacing:var(--dv-eyebrow-letter-spacing);color:var(--hui-muted);}
.dv-object-heading{display:flex;align-items:center;gap:var(--dv-object-heading-gap);margin:0 0 var(--hui-space-control);}
.dv-object-heading>div{min-width:0;}
.dv-object-icon{background:var(--hui-selected);color:var(--hui-accent);border:var(--hui-hairline) solid var(--hui-border);border-radius:var(--dv-object-icon-border-radius);padding:var(--hui-space-control);display:flex;flex-shrink:0;}
.dv-object-title{display:block;font-size:var(--hui-font-subject);line-height:1.4;overflow-wrap:anywhere;}
.dv-object-heading p{font-size:var(--hui-font-caption);color:var(--hui-muted);margin:var(--hui-space-fine) 0;overflow-wrap:anywhere;}
.dv-object-actions{display:flex;gap:var(--hui-space-tight);}
.dv-object-actions button{font-size:var(--hui-font-caption);padding:var(--hui-space-dense) var(--hui-space-small);flex:1;background:var(--dv-object-action-background);border-color:var(--hui-border);}
.dv-object-actions .dv-icon{flex:0;min-height:var(--dv-icon-control-size);}
.dv-task-nav{display:flex;min-width:0;max-width:100%;overflow-x:auto;overscroll-behavior-x:contain;padding:var(--hui-space-tight) var(--hui-space-control) 0;gap:var(--hui-space-micro);border-bottom:var(--hui-hairline) solid var(--line);flex-shrink:0;scrollbar-width:thin;}
.hui-root .dv-task-nav .hui-button{flex:1 0 auto;min-width:max-content;padding:var(--hui-space-small) var(--hui-space-dense);border:0;border-bottom:var(--dv-tab-indicator-width) solid transparent;border-radius:0;font-size:var(--hui-font-meta);white-space:nowrap;color:var(--hui-muted);background:transparent;gap:var(--hui-space-tight);}
.hui-root .dv-task-nav .hui-button span{white-space:nowrap;overflow-wrap:normal;flex-shrink:0;}
.hui-root .dv-task-nav .hui-button.dv-active{color:var(--hui-accent);border-bottom-color:var(--hui-accent);font-weight:600;}
.dv-section{padding:var(--hui-space-large);}
.dv-section .dv-section{padding:var(--hui-space-control) 0;}
.dv-section-heading{display:flex;justify-content:space-between;align-items:center;font-weight:600;margin:0 0 var(--hui-space-medium);}
.dv-section-heading small{color:var(--hui-muted);font-weight:400;}
.dv-row{display:flex;align-items:center;justify-content:space-between;gap:var(--hui-space-small);min-width:0;}
.dv-inline,.dv-actions{display:flex;align-items:center;gap:var(--dv-actions-gap);flex-wrap:wrap;}
.dv-actions{margin:var(--hui-space-control) 0;}
.dv-card{padding:var(--hui-space-medium);border:var(--hui-hairline) solid var(--line);background:var(--hui-surface);border-radius:var(--dv-card-border-radius);margin:var(--hui-space-control) 0;overflow-wrap:anywhere;}
.dv-card>button{margin:var(--hui-space-tight);}
.dv-muted{color:var(--muted);font-size:var(--hui-font-meta);}
.dv-note,.dv-warning,.dv-error{padding:var(--hui-space-control) var(--hui-space-medium);border-radius:var(--dv-error-border-radius);font-size:var(--hui-font-meta);background:var(--hui-canvas);color:var(--hui-muted);overflow-wrap:anywhere;}
.dv-warning{color:var(--hui-warning);background:var(--hui-warning-surface);border:var(--hui-hairline) solid var(--hui-warning);}
.dv-error{color:var(--hui-danger);background:var(--hui-danger-surface);border:var(--hui-hairline) solid var(--hui-danger);}
.dv-warning-text{color:var(--hui-warning);}
.dv-segments{display:flex;gap:var(--hui-space-tight);background:var(--hui-canvas);padding:var(--hui-space-tight);border-radius:var(--dv-segments-border-radius);flex-wrap:wrap;margin:var(--hui-space-small) 0 var(--hui-space-medium);}
.dv-segments button{flex:1;border-color:transparent;background:transparent;color:var(--hui-muted);white-space:nowrap;font-size:var(--hui-font-meta);}
.dv-segments .dv-selected{background:var(--hui-surface);color:var(--hui-accent);box-shadow:var(--dv-selected-box-shadow);border-color:var(--hui-border);}
.dv-category button{gap:var(--hui-space-small);}
.dv-field{display:flex;flex-direction:column;gap:var(--hui-space-dense);margin:var(--hui-space-control) 0;}
.dv-annotation{margin-bottom:var(--hui-space-tight);}
.dv-annotation textarea{background:var(--hui-canvas);border-color:var(--hui-border);}
.dv-reference-editor{margin:var(--hui-space-control) 0;font-size:var(--hui-font-caption);}
.dv-reference-editor button{min-height:var(--dv-reference-editor-min-height)!important;font-size:var(--hui-font-caption)!important;border-color:var(--hui-border)!important;}
.dv-reference-editor section>div:first-child{color:var(--hui-muted)!important;}
.dv-reference-editor section>div:first-child>small{font-size:var(--hui-font-overline);}
.dv-evidence{border-top:var(--hui-hairline) solid var(--line);margin-top:var(--hui-space-flow);padding-top:var(--hui-space-control);}
.dv-evidence>.dv-muted{font-size:var(--hui-font-caption);margin:0 0 var(--dv-muted-margin);}
.dv-screenshot>span{display:flex;align-items:center;gap:var(--hui-space-small);}
.dv-evidence summary{font-size:var(--hui-font-caption);color:var(--hui-muted);display:flex;gap:var(--dv-evidence-gap);}
.dv-evidence summary>svg{flex-shrink:0;}
.dv-lanes>div{display:grid;grid-template-columns:var(--dv-lane-label-width) minmax(0,1fr);gap:var(--hui-space-medium);border-bottom:var(--hui-hairline) solid var(--line);padding:var(--dv-lanes-padding) 0;font-size:var(--hui-font-meta);}
.dv-lanes dd small{display:block;color:var(--muted);overflow-wrap:anywhere;}
.dv-submit{display:flex;align-items:center;justify-content:space-between;padding:var(--hui-space-medium) var(--hui-space-large);gap:var(--hui-space-medium);border-top:var(--hui-hairline) solid var(--line);background:var(--hui-surface);flex-shrink:0;}
.dv-submit small{color:var(--hui-muted);font-size:var(--hui-font-overline);}
.dv-primary{background:var(--hui-accent);border:var(--hui-hairline) solid var(--hui-accent);color:var(--hui-on-accent);box-shadow:var(--dv-primary-box-shadow);}
.dv-primary:hover{background:var(--hui-accent-hover);color:var(--hui-on-accent);}
.dv-submit .dv-primary{min-width:var(--dv-primary-min-width);margin-left:auto;}
.dv-link{padding:var(--hui-space-dense) var(--hui-space-micro);color:var(--hui-accent);background:transparent;border:0;text-decoration:none;}
.dv-shell .dv-resize-top{display:none;}
.dv-shell .dv-resize{position:absolute;left:0;right:0;bottom:0;z-index:5;width:100%;height:var(--dv-resize-height);min-height:0;padding:0;border:0;border-radius:0;background:transparent;box-shadow:none;touch-action:none;cursor:ns-resize;}
.dv-shell .dv-resize:hover,.dv-shell .dv-resize:focus-visible{background:color-mix(in srgb,var(--hui-accent) 20%,transparent);}
.dv-shell .dv-resize:focus-visible{outline-offset:var(--dv-resize-outline-offset);}
.dv-status-panel{border-bottom:var(--hui-hairline) solid var(--line);background:var(--hui-canvas);max-height:var(--dv-status-panel-max-height);overflow:auto;flex-shrink:0;}
.dv-settings,.dv-picker{background:var(--hui-canvas);border-bottom:var(--hui-hairline) solid var(--line);}
.dv-settings .dv-row{margin:var(--hui-space-tight) 0;}
.dv-search{display:flex;align-items:center;gap:var(--hui-space-small);background:var(--hui-surface);border:var(--hui-hairline) solid var(--hui-input-border);border-radius:var(--dv-search-border-radius);padding-left:var(--hui-space-medium);margin:var(--hui-space-control) 0;}
.dv-search input{border:0;min-width:0;width:100%;background:transparent;}
.dv-object-list{max-height:var(--dv-object-list-max-height);overflow:auto;margin:var(--hui-space-control) 0;}
.dv-object-list button{display:flex;width:100%;justify-content:flex-start;text-align:left;gap:var(--hui-space-control);margin:var(--dv-object-list-margin) 0;}
.dv-object-list span{min-width:0;}
.dv-object-list strong,.dv-object-list small{display:block;overflow-wrap:anywhere;}
.dv-object-list small{color:var(--muted);}
.dv-result{text-align:center;padding:var(--dv-result-padding-block) var(--hui-space-relaxed);}
.dv-result-symbol{width:var(--dv-result-symbol-size);height:var(--dv-result-symbol-size);display:inline-grid;place-content:center;border-radius:50%;color:var(--hui-accent);background:var(--hui-selected);}
.dv-result-symbol.dv-amber{background:var(--hui-warning-surface);color:var(--hui-warning);}
.dv-result .dv-lanes{text-align:left;}
.dv-result>.dv-actions{justify-content:center;}
.dv-result>small{display:block;color:var(--muted);margin:var(--hui-space-control);}
.dv-pre{white-space:pre-wrap;overflow-wrap:anywhere;}
.dv-inline-message{font-size:var(--hui-font-caption);margin:var(--hui-space-control) var(--hui-space-large) 0;}
.dv-selection-note{padding:var(--hui-space-medium);background:var(--hui-surface);border:var(--hui-hairline) solid var(--hui-border);border-radius:0 0 var(--dv-selection-note-bottom-radius) var(--dv-selection-note-bottom-radius);max-width:var(--dv-selection-note-max-width);box-shadow:var(--dv-selection-note-box-shadow);}
.dv-selection-note button{margin-top:var(--hui-space-small);}
.dv-dialog{position:absolute;inset:0;background:var(--dv-dialog-background);backdrop-filter:var(--dv-dialog-backdrop-filter);z-index:4;padding:var(--hui-space-major) var(--hui-space-section);display:flex;flex-direction:column;justify-content:center;text-align:center;}
.dv-dialog>svg{margin:0 auto;color:var(--dv-dialog-icon-color);}
.dv-dialog .dv-actions{justify-content:center;}
.dv-resource-bytes{display:flex;flex-direction:column;align-items:flex-start;gap:var(--hui-space-small);}.dv-resource-bytes img{max-width:100%;height:auto;}.dv-resource-bytes a{color:var(--accent);overflow-wrap:anywhere;}.dv-resource-bytes pre{width:100%;box-sizing:border-box;}
.dv-file-directory{padding:0 var(--hui-space-large);background:var(--hui-canvas);border-bottom:var(--hui-hairline) solid var(--line);overflow-wrap:anywhere;min-width:0;}
.dv-file-directory>summary{display:flex;align-items:center;gap:var(--hui-space-small);min-height:var(--dv-file-directory-min-height);font-size:var(--hui-font-caption);list-style:none;}
.dv-file-directory>summary::-webkit-details-marker{display:none;}
.dv-file-directory>summary::before{content:"▸";color:var(--hui-muted);flex-shrink:0;}
.dv-file-directory[open]>summary::before{content:"▾";}
.dv-file-location-label,.dv-file-readonly{flex-shrink:0;color:var(--hui-muted);}
.dv-file-location-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--hui-accent);}
.dv-file-readonly{margin-left:auto;color:var(--hui-warning);}
.dv-file-directory dl{margin:0;padding:var(--hui-space-tight) 0 var(--hui-space-medium);font-size:var(--hui-font-caption);}
.dv-file-directory dl>div+div{margin-top:var(--hui-space-small);}
.dv-file-directory dt{color:var(--hui-muted);}
.dv-file-directory dd,.dv-file-directory code{white-space:normal;overflow-wrap:anywhere;}
.dv-file-handoff textarea{min-height:var(--dv-file-handoff-min-height);font:var(--hui-font-caption)/1.7 var(--hui-mono);}.dv-file-result .dv-code{overflow-wrap:anywhere;}
.dv-code{overflow-wrap:anywhere;}
.dv-detail-toolbar{display:flex;gap:var(--hui-space-dense);flex-wrap:wrap;}
.dv-danger{color:var(--hui-danger);}
.dv-history-item{width:100%;justify-content:flex-start;text-align:left;}
.dv-history-image{max-height:var(--dv-history-image-max-height);object-fit:contain;}
.dv-disclosure{margin:var(--hui-space-control) 0;}
.dv-badge{display:inline-block;border-radius:var(--dv-badge-border-radius);padding:var(--hui-space-fine) var(--hui-space-dense);background:var(--hui-selected);color:var(--hui-accent);font-size:var(--hui-font-overline);}

.dv-target-tools>summary{min-height:var(--dv-target-tools-min-height);font-size:var(--hui-font-meta);color:var(--hui-muted);}
.dv-object .ifx-target{gap:var(--hui-space-tight);border:0;padding:0;background:transparent;}
.dv-object .ifx-target h3{font-size:var(--hui-font-card-title);margin:0;}
.dv-object .ifx-target>p{font-size:var(--hui-font-caption);margin:var(--hui-space-fine) 0;}
.dv-object .ifx-target .hui-disclosure{font-size:var(--hui-font-caption);margin:var(--hui-space-tight) 0;}
.dv-object .ifx-target .hui-disclosure summary{min-height:var(--dv-target-disclosure-height);min-block-size:var(--dv-target-disclosure-height);padding:var(--hui-space-tight) 0;}
.dv-object-actions{flex-wrap:wrap;margin-top:var(--hui-space-tight);}
.dv-object .dv-object-actions .hui-button{min-height:var(--dv-compact-control-height);}
.dv-shell.dv-collapsed .dv-brand strong{font-size:var(--hui-font-meta);letter-spacing:0;}
.dv-toolbar{height:var(--dv-toolbar-compact-height);}
.dv-toolbar .hui-button{min-height:var(--dv-compact-control-height);}
.dv-object{flex-shrink:0;max-height:50%;padding:var(--hui-space-small) var(--hui-space-flow);}
.dv-object>.dv-row .hui-button{min-height:var(--dv-object-action-height);height:var(--dv-object-action-height);padding:var(--hui-space-tight);}
.dv-shell .hui-button:focus-visible{outline-offset:var(--dv-control-focus-inset);}
@media(max-width:479px){.dv-shell.dv-expanded{top:auto!important;bottom:0!important;left:0!important;right:0!important;width:100vw;max-width:100vw;height:min(max(var(--dv-min-height),var(--dv-height)),calc(100dvh - var(--dv-expanded-viewport-clearance)));filter:var(--dv-expanded-filter);}
.dv-expanded .dv-workspace{border-radius:0;}
.dv-shell .dv-resize-top{display:block;top:0;bottom:auto;}
.dv-shell .dv-resize-bottom{display:none;}
.dv-task-nav{padding:var(--hui-space-tight) var(--dv-task-nav-narrow-inset) 0;}
.dv-task-nav button{font-size:var(--hui-font-caption);}
.dv-task-nav button svg{display:none;}
.dv-object{padding-left:var(--hui-space-medium);padding-right:var(--hui-space-medium);}
.dv-section{padding:var(--hui-space-flow);}
.dv-toolbar{border-radius:0;}
.dv-shell .dv-drag{display:none;}
.dv-submit{padding:var(--hui-space-control) var(--hui-space-medium);}
}

@media(max-width:479px){.dv-toolbar button>span:not(.dv-dot){display:none;}}
@media(max-width:359px){.dv-toolbar .dv-brand strong{display:none;}}
@media(prefers-reduced-motion:reduce){*{transition:var(--dv-reduced-motion-transition)!important;animation:none!important;scroll-behavior:auto!important;}
}

`;
