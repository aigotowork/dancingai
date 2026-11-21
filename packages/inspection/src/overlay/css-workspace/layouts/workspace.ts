import {cssStudioStyles} from '../visual/studio-styles.js';
import {cssVisualControlStyles} from '../visual/controls-styles.js';
import {cssPreviewStyles} from '../visual/preview-styles.js';
import {cssColorStyles} from '../visual/color-styles.js';
/** @aiPurpose Arrange CSS toolbar, scrolling observations and local preview without task logic. */
export function createCssWorkspaceLayout(document: Document, slots: {toolbar: Node; observations: Node; preview: Node; status: Node}): HTMLElement {
  const layout = document.createElement('div'); layout.className = 'css-workspace-layout hui-tool-column';
  const header = document.createElement('header'); header.className = 'css-workspace-toolbar'; header.append(slots.toolbar);
  const body = document.createElement('div'); body.className = 'css-workspace-observations hui-tool-reader'; body.append(slots.observations);
  const footer = document.createElement('footer'); footer.append(slots.preview, slots.status);
  layout.append(header, body, footer); return layout;
}
export const cssWorkspaceStyles = `
.css-workspace{height:100%;min-height:0;min-width:0;font-size:12px}
.css-workspace-layout{display:flex;flex-direction:column;height:100%;min-height:0}
.css-workspace{--css-compact-target-width:88px;--css-compact-space:4px}
.css-compact-target{display:none}
.css-workspace[data-compact="true"]{container-type:normal;height:auto;width:max-content;max-width:100%}
.css-workspace[data-compact="true"] .css-workspace-toolbar{gap:0;padding:0;border:0}
.css-workspace[data-compact="true"] .css-compact-target{display:block;max-width:var(--css-compact-target-width);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding-inline:var(--css-compact-space);color:var(--hui-muted)}
.css-workspace[data-compact="true"] .css-compact-reset{display:inline-flex}
.css-workspace[data-compact="true"] .css-workspace-search,.css-workspace[data-compact="true"] .css-workspace-actions>[aria-label="显示默认值"],.css-workspace[data-compact="true"] .css-workspace-actions>[aria-label="隐藏默认值"],.css-workspace[data-compact="true"] .css-workspace-actions>[aria-label="复制当前 CSS"],.css-workspace[data-compact="true"] .css-workspace-observations,.css-workspace[data-compact="true"] footer>.hui-disclosure{display:none}
.css-workspace[data-compact="true"] footer{padding:0;border:0}
.css-workspace[data-compact="true"] footer:has(.css-status[hidden]){display:none}
.css-workspace .css-workspace-toolbar{display:flex;flex-direction:column;align-items:stretch;gap:4px;padding:8px;border-bottom:1px solid var(--hui-border);flex:none;min-width:0}
.css-workspace .css-workspace-actions{display:flex;align-items:center;flex-wrap:nowrap;gap:4px;min-width:0;overflow-x:auto;overscroll-behavior:contain}
.css-workspace .css-workspace-actions>.hui-icon-button{flex:none}
.css-workspace-search{min-width:100px;flex:1;width:100%}
.css-workspace .css-workspace-filters{display:flex;align-items:center;flex-wrap:nowrap;gap:4px;width:100%;min-width:0;box-sizing:border-box}
.css-workspace .css-workspace-filters>.hui-button{flex:none;height:26px;min-height:26px;padding-inline:8px;font-size:12px}
.css-workspace .css-workspace-filters .css-workspace-search{height:28px;width:auto;min-width:100px;flex:1 1 100px;box-sizing:border-box}
.css-workspace[data-compact="true"] .css-workspace-filters{display:none}
.css-workspace-observations{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;padding:8px}
.css-workspace .hui-tabs-list{margin-bottom:8px}
.css-workspace .css-observation h3{margin:0 0 8px;font-size:12px;font-weight:500;color:var(--hui-muted);overflow-wrap:anywhere}
.css-workspace .css-group{margin:0 0 12px;min-width:0}
.css-workspace .css-group h4{font-size:12px;margin:0 0 4px}
.css-workspace .css-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) auto;gap:6px;align-items:start;padding:4px 0;border-bottom:1px solid var(--hui-border)}
.css-workspace .css-row code{font:11px/1.6 var(--hui-mono);white-space:pre-wrap;overflow-wrap:anywhere;min-width:0}
.css-workspace .css-row>.hui-disclosure{grid-column:1/-1;margin:0;font-size:11px}
.css-workspace .css-row-actions{display:flex;gap:2px}
.css-workspace .css-row-actions>.hui-icon-button{min-height:24px;min-width:24px;width:24px;height:24px}
.css-workspace .css-theme-header{display:flex;align-items:center;justify-content:space-between}
.css-workspace .css-theme-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px;align-items:center;margin:4px 0}
.css-workspace .css-theme-row code{overflow-wrap:anywhere;font-size:11px}
.css-workspace .css-theme-row select{min-width:0;width:100%}
.css-workspace .css-provenance{white-space:pre-wrap;overflow-wrap:anywhere;font:11px/1.5 var(--hui-mono);margin:4px 0}
.css-workspace footer{flex:none;border-top:1px solid var(--hui-border);padding:8px}
.css-workspace .css-preview-fields{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:6px}
.css-workspace .css-preview-fields .hui-input{min-width:0;width:100%}
.css-workspace .css-preview-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:6px}
.css-workspace .css-status{margin:4px 0 0;font-size:12px;color:var(--hui-muted);overflow-wrap:anywhere}
.css-workspace [role=alert]{color:var(--hui-danger)}
.css-workspace .css-gaps-trigger{margin:8px 0 0;gap:4px;width:auto;min-height:26px;font-size:11px}
.css-workspace .css-gaps-popover p{margin:6px 0;font-size:12px;line-height:1.5}

.css-workspace{--css-editor-width:370px;--css-control-space:4px;--css-field-space:6px;--css-section-space:8px;--css-tight-space:2px;--css-text-small:11px;--css-text-body:12px;--css-text-heading:13px;--css-text-badge:10px;--css-control-basis:60px;--css-line-width:1px;--css-corner-radius:3px;--css-code-leading:1.5;--css-curve-size:64px;--css-image-preview-height:50dvh;--css-editor-height:620px;--css-editor-inset:10px;--css-control-gap:var(--css-field-space);--css-swatch-size:16px;--css-thumbnail-height:80px;--css-channel-width:62px}
.css-workspace .css-value-control{display:flex;gap:var(--css-control-space);flex-wrap:wrap;min-width:0}
.css-workspace .css-value-control .hui-input{min-width:0;flex:1;width:var(--css-control-basis);max-width:100%}
.css-workspace .css-color-swatch{display:inline-block;width:var(--css-swatch-size);height:var(--css-swatch-size);flex:none;vertical-align:middle;margin-inline-end:var(--css-control-space);border:var(--css-line-width) solid var(--hui-border);border-radius:var(--css-corner-radius)}
.css-workspace .css-editor{box-sizing:border-box;width:min(var(--css-editor-width),calc(100vw - 2 * var(--css-editor-inset)));max-width:calc(100vw - 2 * var(--css-editor-inset));max-height:min(var(--css-editor-height),calc(100dvh - 2 * var(--css-editor-inset)));overflow:auto;overscroll-behavior:contain;padding:var(--css-editor-inset);color:var(--hui-text);font-size:var(--css-text-body)}
.css-workspace .css-editor h4{margin:0 0 var(--css-section-space);font-size:var(--css-text-heading)}
.css-workspace .css-editor h5{font:var(--css-text-small)/var(--css-code-leading) var(--hui-mono);margin:0;overflow-wrap:anywhere}
.css-workspace .css-editor-grid{display:grid;grid-template-columns:minmax(0,1fr);gap:var(--css-section-space)}
.css-workspace .css-editor-margin,.css-workspace .css-editor-padding,.css-workspace .css-editor-radius{grid-template-columns:repeat(2,minmax(0,1fr))}
.css-workspace .css-editor-cell{min-width:0;border-bottom:var(--css-line-width) solid var(--hui-border);padding-bottom:var(--css-field-space)}
.css-workspace .css-draft-value{display:block;white-space:pre-wrap;overflow-wrap:anywhere;font:var(--css-text-small)/var(--css-code-leading) var(--hui-mono);margin-bottom:var(--css-control-space);color:var(--hui-muted)}
.css-workspace .css-editor-field{display:flex;align-items:center;gap:var(--css-field-space);min-width:0;margin-block:var(--css-control-space)}
.css-workspace .css-editor-field>span{flex:none;font-size:var(--css-text-small)}
.css-workspace .css-editor-field>.hui-input{flex:1;width:0}
.css-workspace .css-editor .hui-input{box-sizing:border-box;min-width:0;max-width:100%}
.css-workspace .css-editor select,.css-workspace .css-raw-value{width:100%}
.css-workspace .css-raw-value{font:var(--css-text-small)/var(--css-code-leading) var(--hui-mono);resize:vertical}
.css-workspace .css-editor-link{display:flex;align-items:center;gap:var(--css-control-space);margin-bottom:var(--css-section-space)}
.css-workspace .css-editor-actions{display:flex;position:sticky;bottom:calc(-1 * var(--css-editor-inset));align-items:center;gap:var(--css-field-space);justify-content:flex-end;background:var(--hui-surface);margin-top:var(--css-section-space);padding:var(--css-section-space) 0 0}
.css-workspace .css-editor-count{margin-right:auto;font-size:var(--css-text-small);color:var(--hui-muted)}
.css-workspace .css-color-control{display:flex;align-items:center;gap:var(--css-field-space);flex-wrap:wrap;min-width:0}
.css-workspace .css-color-info{font-size:var(--css-text-small);flex:1}
.css-workspace .css-color-channels{display:flex;gap:var(--css-control-space);width:100%}
.css-workspace .css-color-channels>label{flex:1;min-width:0}
.css-workspace .css-color-control input[type=number]{width:var(--css-channel-width)}
.css-workspace .css-image-control{display:flex;flex-wrap:wrap;gap:var(--css-field-space);min-width:0}
.css-workspace .css-image-control>.css-editor-field,.css-workspace .css-image-control>input[type=file]{width:100%;max-width:100%;min-width:0}
.css-workspace .css-image-thumbnail{max-width:100%;width:100%;height:var(--css-thumbnail-height);object-fit:contain;background:var(--hui-surface)}
.css-workspace .css-image-status{margin:0;overflow-wrap:anywhere}

.css-workspace .css-row-value{display:flex;align-items:center;gap:var(--css-control-space);max-width:100%;overflow:hidden}
.css-workspace .css-row-value>span:last-child{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.css-workspace .css-source-button{width:auto!important;gap:var(--css-tight-space);font-size:var(--css-text-badge)}
.css-workspace .css-row-popover{box-sizing:border-box;width:min(var(--css-editor-width),calc(100vw - 2 * var(--css-editor-inset)));padding:var(--css-editor-inset);max-height:calc(100dvh - 2 * var(--css-editor-inset));overflow:auto;font-size:var(--css-text-body)}
.css-workspace .css-row-popover h4{font-size:var(--css-text-body);margin:0 0 var(--css-field-space)}
.css-workspace .css-row-popover p{overflow-wrap:anywhere}
.css-workspace .css-row-image{display:block;max-width:100%;max-height:var(--css-image-preview-height);object-fit:contain}

.css-workspace .css-easing-curve{width:var(--css-curve-size);height:var(--css-curve-size);flex:none;background:var(--hui-surface);border:var(--css-line-width) solid var(--hui-border)}
.css-workspace .css-easing-channels{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--css-control-space);flex:1;min-width:0}

.css-workspace .css-value-edit{display:block;border:0;background:none;color:inherit;padding:0;margin:0;min-width:0;font:inherit;text-align:left;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.css-workspace .css-value-edit:focus-visible{outline:var(--css-tight-space) solid var(--hui-accent);outline-offset:var(--css-tight-space)}

.css-workspace{--css-sample-width:32px;--css-sample-height:20px;--css-sample-travel:12px;--css-sample-child:5px;--css-sample-font:16px;--css-sample-font-min:10px;--css-sample-font-max:24px;--css-sample-unit:1px;--css-sample-border:2px;--css-sample-rule:1px;--css-sample-radius:3px;--css-sample-gap:var(--css-tight-space)}
.css-workspace .css-value-sample{display:inline-flex;position:relative;align-items:center;justify-content:flex-start;flex:none;width:var(--css-sample-width);height:var(--css-sample-height);overflow:hidden;vertical-align:middle;color:var(--hui-accent);font-size:var(--css-sample-font);padding:0;border:0;background:none;box-sizing:border-box}
.css-workspace .css-sample-subject{display:block;box-sizing:border-box;max-width:100%;max-height:100%;overflow:hidden}
.css-workspace .css-sample-font .css-sample-subject{line-height:1;font-size:var(--css-sample-font)}
.css-workspace :is(.css-sample-radius,.css-sample-border) .css-sample-subject{width:var(--css-sample-width);height:var(--css-sample-height);border:var(--css-sample-border) solid currentColor}
.css-workspace .css-sample-spacing{border-inline:var(--css-sample-rule) solid var(--hui-muted)}
.css-workspace .css-sample-spacing .css-sample-subject{height:var(--css-sample-child);background:currentColor;min-width:var(--css-sample-child)}
.css-workspace .css-sample-layout .css-sample-subject{display:flex;gap:var(--css-sample-gap);grid-template-columns:repeat(2,1fr);width:var(--css-sample-width);height:var(--css-sample-height);align-items:center}
.css-workspace .css-sample-layout i{display:block;width:var(--css-sample-child);height:var(--css-sample-child);background:currentColor;flex:none}
.css-workspace .css-sample-motion{cursor:pointer;gap:var(--css-sample-gap)}
.css-workspace .css-sample-motion .css-sample-subject{flex:none;width:var(--css-sample-child);height:var(--css-sample-child);background:currentColor;border-radius:var(--css-sample-radius)}
.css-workspace .css-editor-sample{--css-sample-width:72px;--css-sample-height:28px;--css-sample-travel:36px;margin-block:var(--css-control-space)}

.css-workspace .css-easing-curve[hidden]{display:none}
.css-workspace footer>.hui-disclosure>summary{display:none}
.css-workspace .css-workspace-actions>.hui-icon-button{width:26px;height:26px;min-width:26px;min-height:26px}
.css-workspace[data-compact="true"] [aria-label="将当前 CSS 加入上下文"],.css-workspace[data-compact="true"] [aria-label="自定义 CSS 预览"]{display:none}
${cssVisualControlStyles}
${cssPreviewStyles}
${cssColorStyles}
${cssStudioStyles}
`;
