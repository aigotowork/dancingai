/** Explorer-specific layout and finite navigation glyphs; controls belong to @dancingai/ui/dom. */
import { COMPONENT_OUTLINE } from "../browser/presentation.js";
export const explorationLayout = `
:host{--exploration-preview-color:#356caa;--exploration-preview-label-background:#eaf2fc}
:host{--exploration-outline-color:${COMPONENT_OUTLINE.color};--exploration-outline-width:1px;--exploration-label-width:320px;--exploration-label-overview-width:200px;--exploration-label-control:${COMPONENT_OUTLINE.labelHeight}px;--exploration-toolbar-control:28px;--exploration-label-text:11px;--exploration-label-padding:4px;--exploration-details-width:320px;--exploration-details-height:260px;--exploration-connector-opacity:.6}
.exploration-label-connectors{position:fixed;inset:0;inline-size:100%;block-size:100%;overflow:visible;pointer-events:none;stroke:var(--exploration-outline-color);stroke-width:var(--exploration-outline-width);opacity:var(--exploration-connector-opacity)}
.exploration-label-connectors [data-hidden]{display:none}
.box{position:fixed;border:var(--exploration-outline-width) solid rgb(22 119 255 / 40%);box-sizing:border-box;pointer-events:none}
.box[data-emphasis]{border:${COMPONENT_OUTLINE.width}px solid ${COMPONENT_OUTLINE.color};background:${COMPONENT_OUTLINE.fill}}
.box[data-preview]{border:${COMPONENT_OUTLINE.width}px dashed var(--exploration-preview-color);background:transparent}
.box[data-coincident],.box[data-host-selected]{border-color:transparent;background:transparent}
.hui-root.exploration-boundary{position:fixed;container-type:normal;inline-size:max-content;max-inline-size:var(--exploration-label-available);background:transparent;pointer-events:none;visibility:hidden;--hui-control-height:var(--exploration-label-control);font-size:var(--exploration-label-text);z-index:1}
.exploration-boundary[data-current],.exploration-boundary[data-labeled]{visibility:visible}
.exploration-boundary[data-label-overflow]{visibility:hidden}
.exploration-boundary[data-labeled]:not([data-current]){--exploration-label-width:var(--exploration-label-overview-width)}
.exploration-boundary[data-labeled]:not([data-current]) .exploration-label-actions{display:none}
.exploration-boundary[data-open]{z-index:3}
.exploration-label-line{display:flex;align-items:stretch;height:var(--exploration-label-control);max-inline-size:var(--exploration-label-available);background:var(--hui-surface);pointer-events:none}
.hui-root .hui-button.exploration-label{box-sizing:border-box;min-inline-size:0;max-inline-size:var(--exploration-label-width);min-block-size:var(--exploration-label-control);height:var(--exploration-label-control);padding:2px 5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:500 11px/16px ui-monospace,SFMono-Regular,Menlo,monospace;border:0;border-radius:0;color:white;background:${COMPONENT_OUTLINE.color};pointer-events:none}
.box:not([data-emphasis]):not([data-host-selected]) .hui-button.exploration-label{color:var(--exploration-preview-color);background:var(--exploration-preview-label-background)}
.exploration-label-role{box-sizing:border-box;flex:none;padding:2px 4px;font:500 10px/16px system-ui;color:var(--exploration-preview-color);background:var(--exploration-preview-label-background);border-inline-end:1px solid var(--hui-border)}
.exploration-label-role[hidden]{display:none}
.exploration-boundary[data-current] .hui-button.exploration-label,.exploration-boundary[data-labeled] .hui-button.exploration-label{pointer-events:auto}
.exploration-label-actions{display:flex;visibility:hidden;flex:none;background:var(--hui-surface);border-radius:var(--hui-radius);pointer-events:none}
.hui-root.exploration-boundary .exploration-label-actions .hui-icon-button{box-sizing:border-box;inline-size:var(--exploration-label-control);block-size:var(--exploration-label-control);min-block-size:var(--exploration-label-control);padding:1px;border:0;border-radius:0}
.exploration-boundary[data-open] .exploration-label-actions{visibility:visible;pointer-events:auto}
.exploration-label-details{position:absolute;inset-block-start:100%;inset-inline-start:0;box-sizing:border-box;inline-size:min(var(--exploration-details-width),var(--exploration-label-available));max-block-size:min(var(--exploration-details-height),var(--exploration-details-available));overflow:auto;padding:var(--hui-space);background:var(--hui-surface);border:var(--exploration-outline-width) solid var(--hui-border);border-radius:var(--hui-radius);box-shadow:var(--hui-shadow);overflow-wrap:anywhere;pointer-events:none}
.exploration-boundary[data-current] .exploration-label-details{pointer-events:auto}
.exploration-label-details[hidden]{display:none}
.exploration-boundary[data-details-above] .exploration-label-details{inset-block-start:auto;inset-block-end:100%}
.exploration-label-details strong,.exploration-label-details small{display:block}
.exploration-label-details p,.exploration-label-details h4{margin:var(--exploration-label-padding) 0}
.exploration.bar{position:fixed;right:12px;bottom:12px;z-index:2;width:min(440px,calc(100vw - 24px));padding:8px;pointer-events:auto}
.exploration[data-dancingai-exploration-section]{position:static;width:100%;min-width:0;display:none}
.exploration .exploration-toolbar{--hui-control-height:var(--exploration-toolbar-control);display:flex;align-items:center;gap:4px;min-height:36px;flex-wrap:wrap;}
.exploration.exploration-compact{container-type:normal;min-width:0;width:max-content;max-width:100%}
.exploration .exploration-toolbar[data-compact="true"]{flex-wrap:nowrap;min-height:var(--hui-control-height);gap:var(--hui-toolbar-gap)}
.exploration .exploration-toolbar[data-compact="true"]>strong,.exploration .exploration-toolbar[data-compact="true"]>.exploration-count,.exploration .exploration-toolbar[data-compact="true"]>[aria-label="全部深度"],.exploration .exploration-toolbar[data-compact="true"]>[aria-label="显示全部节点"],.exploration .exploration-toolbar[data-compact="true"]>[aria-label^="只看"]{display:none}
.exploration[data-compact="true"] .exploration-breadcrumbs,.exploration[data-compact="true"]>.exploration-tree,.exploration[data-compact="true"]>.exploration-note{display:none}
.exploration .exploration-navigation{position:sticky;top:0;z-index:2;background:var(--hui-surface);isolation:isolate}
.exploration .exploration-toolbar>strong{margin-right:auto}
.exploration .exploration-count{margin:0 4px}
@media(max-width:440px){.exploration .exploration-toolbar>.exploration-count{display:none}}
.exploration .exploration-breadcrumbs{display:flex;align-items:center;gap:0;min-width:0;max-width:100%;height:44px;box-sizing:border-box;overflow-x:auto;overflow-y:hidden;padding:4px 0;flex-wrap:nowrap}
.exploration .exploration-breadcrumbs>.hui-button{display:block;flex:0 0 auto;max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.exploration .exploration-tree{min-width:0;max-height:40vh;overflow:auto;padding:4px 0}
.exploration .exploration-row{display:flex;align-items:center;position:relative;gap:0;min-width:0;height:28px;--hui-control-height:28px}
.exploration .exploration-row[data-selected]{background:var(--hui-selected);border-radius:var(--hui-radius)}
.hui-root.exploration .exploration-row .hui-button.exploration-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left;justify-content:flex-start;padding-inline:4px;font-weight:400}
.exploration .exploration-actions{flex:none;opacity:0}
.exploration .exploration-row:hover .exploration-actions,.exploration .exploration-row:focus-within .exploration-actions,.exploration .exploration-row[data-selected] .exploration-actions,.exploration .exploration-actions[aria-expanded="true"]{opacity:1}
.exploration .exploration-note{margin:4px 0;font-size:12px;color:var(--hui-muted)}
.exploration.card,.exploration.exploration-tooltip{--exploration-tooltip-width:320px;--exploration-tooltip-height:260px;position:fixed;z-index:2;padding:var(--hui-space-3,12px);width:min(var(--exploration-tooltip-width),calc(100vw - 16px));max-height:min(var(--exploration-tooltip-height),calc(100vh - 16px));overflow:hidden;pointer-events:none;overflow-wrap:anywhere}
.exploration.card strong,.exploration.exploration-tooltip strong{display:block}.exploration.card p{margin:4px 0;overflow-wrap:anywhere}.exploration.card h4{margin:8px 0 2px}
`;
