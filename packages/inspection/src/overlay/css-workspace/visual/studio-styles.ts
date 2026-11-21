/** Inspection Studio v1.4 CSS block, reconstructed from its token workbench and compact rules. */
export const cssStudioStyles = `
.css-token-workspace{--css-studio-pad:var(--hui-studio-pad);--css-studio-gap:var(--hui-studio-gap);--css-studio-control:var(--hui-studio-control);--css-studio-muted:var(--hui-muted);--css-studio-line:var(--hui-border);--css-studio-soft:var(--hui-hover);--css-studio-accent:var(--hui-accent);background:var(--hui-surface);color:var(--hui-text)}
.css-token-workspace .css-workspace-toolbar{position:sticky;top:0;z-index:1;display:flex;flex-direction:column;gap:0;padding:0;background:var(--hui-surface);border-bottom:var(--hui-hairline) solid var(--css-studio-line)}
.css-token-workspace .css-workspace-actions{padding:var(--hui-studio-tiny) var(--css-studio-pad);gap:var(--hui-studio-tiny);overflow-x:auto;min-height:var(--hui-studio-depth-input)}
.css-token-workspace .css-scope-select{border:0;background:transparent;color:var(--css-studio-muted);font:var(--hui-studio-font-xs) var(--hui-font);min-width:0;max-width:var(--hui-studio-scope-width);margin-right:auto;cursor:pointer;text-overflow:ellipsis}
.css-token-workspace .css-view-controls{padding:0 var(--css-studio-pad) var(--hui-studio-xs);gap:var(--hui-studio-sm);width:100%;box-sizing:border-box;min-height:var(--hui-studio-dense-tab)}
.css-token-workspace .css-view-controls>.hui-button{border:0;border-radius:0;border-bottom:var(--hui-studio-tiny) solid transparent;background:transparent;font-size:var(--hui-studio-font-xs);font-weight:550;padding:var(--hui-studio-xs) 0;height:var(--hui-studio-dense-tab);min-height:var(--hui-studio-dense-tab);color:var(--css-studio-muted)}
.css-token-workspace .css-view-controls>.hui-button[aria-pressed=true]{color:var(--css-studio-accent);border-bottom-color:var(--css-studio-accent)}
.css-token-workspace .css-token-search{display:flex;align-items:center;flex:1;min-width:var(--hui-studio-scope-min-width);height:var(--hui-studio-control);padding:var(--hui-studio-xs);gap:var(--hui-studio-xs);box-sizing:border-box;border:var(--hui-hairline) solid var(--css-studio-line);border-radius:var(--hui-studio-radius);color:var(--css-studio-muted)}
.css-token-workspace .css-token-search .css-workspace-search{border:0;background:transparent;box-shadow:none;outline:0;min-width:0;width:100%;height:var(--hui-studio-search-height);padding:0;font-size:var(--hui-studio-font-xs);flex:1}
.css-token-workspace .css-token-search:focus-within{outline:var(--hui-studio-tiny) solid var(--hui-focus);outline-offset:var(--hui-hairline)}
.css-token-workspace .css-workspace-observations{padding:0;scrollbar-width:thin}
.css-token-workspace .css-workspace-observations>.hui-tabs,.css-token-workspace .css-workspace-observations .hui-tabs-list{margin:0}
.css-token-workspace .css-workspace-observations .hui-tabs-list{display:none}
.css-token-workspace .css-group{margin:0}
.css-token-workspace .css-token-row{display:block;padding:var(--hui-studio-gap) var(--css-studio-pad);border:0;border-top:var(--hui-hairline) solid var(--css-studio-line)}
.css-token-workspace .css-token-row[data-modified=true] .css-token-heading strong:after{content:'';display:inline-block;width:var(--hui-studio-gap);height:var(--hui-studio-gap);margin-left:var(--hui-studio-sm);border-radius:50%;background:var(--css-studio-accent)}
.css-token-workspace .css-token-row:first-child{border-top:0}
.css-token-workspace .css-token-row:hover,.css-token-workspace .css-token-row:focus-within{background:var(--css-studio-soft)}
.css-token-workspace .css-token-heading{display:flex;align-items:center;gap:var(--css-studio-gap)}
.css-token-workspace .css-token-heading>svg{width:var(--hui-studio-icon);height:var(--hui-studio-icon);color:var(--css-studio-muted);flex:none}
.css-token-workspace .css-token-heading>span{display:grid;gap:0;flex:1;min-width:0}
.css-token-workspace .css-token-heading strong{font-size:var(--hui-studio-font-sm);font-weight:550;white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
.css-token-workspace .css-token-heading code{font:var(--hui-studio-font-xs)/1.5 var(--hui-mono);color:var(--css-studio-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.css-token-workspace .css-token-heading .hui-icon-button{height:var(--hui-studio-control);width:var(--hui-studio-control);min-height:var(--hui-studio-control);min-width:var(--hui-studio-control)}
.css-token-workspace .css-token-selector{display:flex;align-items:center;gap:var(--hui-studio-gap);min-width:0;margin-top:var(--hui-studio-xs)}
.css-token-workspace .token-native-color{display:block;width:var(--hui-studio-chip);height:var(--hui-studio-chip);flex:none;border:var(--hui-hairline) solid var(--css-studio-line);border-radius:var(--hui-studio-radius);overflow:hidden}
.css-token-workspace .token-native-color input{width:100%;height:100%;background:none;cursor:pointer;border:0;padding:0}
.css-token-workspace .token-native-color input::-webkit-color-swatch-wrapper{padding:0}
.css-token-workspace .token-native-color input::-webkit-color-swatch{border:0}
.css-token-workspace .token-color-control output{font:var(--hui-studio-font-xs) var(--hui-mono)}
.css-token-workspace .token-swatches{display:flex;align-items:center;gap:var(--hui-studio-xs);margin-left:auto}
.css-token-workspace .token-swatch{height:var(--hui-studio-search-height);width:var(--hui-studio-search-height);border:var(--hui-hairline) solid var(--hui-border);border-radius:50%;padding:0;cursor:pointer;display:grid;place-items:center;color:var(--hui-on-accent)}
.css-token-workspace .token-swatch svg{width:var(--hui-studio-font-xs);height:var(--hui-studio-font-xs)}
.css-token-workspace .token-swatch[aria-pressed=true]{outline:var(--hui-hairline) solid var(--css-studio-accent);outline-offset:var(--hui-studio-tiny)}
.css-token-workspace .token-range-control input[type=range]{flex:1;width:0;min-width:var(--hui-studio-search-height);accent-color:var(--css-studio-accent);height:var(--hui-studio-chip);margin:0}
.css-token-workspace .token-range-control select{height:var(--hui-studio-control);min-width:var(--hui-studio-unit-min-width);width:auto;max-width:var(--hui-studio-unit-max-width);font-size:var(--hui-studio-font-xs);padding:var(--hui-studio-tiny);border-radius:var(--hui-studio-radius)}
.css-token-workspace .spacing-glyph{height:var(--hui-studio-control);width:var(--hui-studio-glyph-width);display:flex;align-items:center;justify-content:center;background:var(--hui-studio-preview-surface);border:var(--hui-hairline) solid var(--hui-studio-preview-border);padding:var(--spacing-preview);box-sizing:border-box;flex:none}
.css-token-workspace .spacing-glyph i{display:block;width:100%;height:100%;min-height:var(--hui-studio-tiny);min-width:var(--hui-studio-tiny);border:var(--hui-hairline) solid var(--hui-studio-preview-border);background:var(--hui-surface);box-sizing:border-box}
.css-token-workspace .font-size-glyph{font:var(--hui-studio-font-body) Georgia,serif;width:var(--hui-studio-glyph-width);flex:none;color:var(--css-studio-muted)}
.css-token-workspace .token-font-control select,.css-token-workspace .token-layout-control select{width:100%;height:var(--hui-studio-control);font-size:var(--hui-studio-font-xs);border-radius:var(--hui-studio-radius);padding:var(--hui-studio-tiny) var(--hui-studio-xs)}
.css-token-workspace .token-expression-control output{font:var(--hui-studio-font-xs) var(--hui-mono);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--css-studio-muted)}
.css-token-workspace .css-class-row{display:flex;align-items:center;gap:var(--hui-studio-sm);padding:var(--hui-studio-sm) var(--css-studio-pad);border-top:var(--hui-hairline) solid var(--css-studio-line);cursor:pointer;min-width:0}
.css-token-workspace .css-class-row>span{display:grid;gap:var(--hui-studio-tiny);flex:1;min-width:0}
.css-token-workspace .css-class-row code{font:var(--hui-studio-font-xs) var(--hui-mono);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.css-token-workspace .css-class-row small{font-size:var(--hui-studio-font-xs);color:var(--css-studio-muted)}
.css-token-workspace .css-class-row>svg{width:var(--hui-studio-icon);height:var(--hui-studio-icon);color:var(--css-studio-muted);flex:none}
.css-token-workspace .css-class-row:hover,.css-token-workspace .css-class-row[aria-pressed=true]{background:var(--css-studio-soft);color:var(--css-studio-accent)}
.css-token-workspace footer{position:relative;padding:0 var(--css-studio-pad);height:var(--hui-studio-action-height);min-height:var(--hui-studio-action-height);box-sizing:border-box;border-top:var(--hui-hairline) solid var(--css-studio-line)}
.css-token-workspace .css-persistent-actions{display:flex;align-items:center;gap:var(--hui-studio-xs);height:calc(var(--hui-studio-action-height) - var(--hui-hairline));min-height:calc(var(--hui-studio-action-height) - var(--hui-hairline))}
.css-token-workspace .css-persistent-actions>.hui-icon-button{width:var(--hui-studio-control);height:var(--hui-studio-control);min-width:var(--hui-studio-control);min-height:var(--hui-studio-control)}
.css-token-workspace .css-scope-count{margin-left:auto;font-size:var(--hui-studio-font-xs);color:var(--css-studio-muted)}
.css-token-workspace .tool-count{font-size:var(--hui-studio-meta-small);position:absolute;right:0;top:0;color:var(--css-studio-accent)}
.css-token-workspace [aria-label="只看已修改的 Tokens"]{position:relative}
.css-token-workspace .css-editor-provenance{max-height:var(--hui-studio-provenance-height);overflow:auto;margin-bottom:var(--hui-studio-sm);border-bottom:var(--hui-hairline) solid var(--css-studio-line)}
.css-token-workspace .css-persistent-actions>[aria-label="将当前 CSS 加入上下文"]{background:var(--css-studio-accent);color:var(--hui-on-accent);border-radius:var(--hui-studio-radius)}
.css-token-workspace .css-gaps-trigger{margin:var(--hui-studio-gap) var(--css-studio-pad)}
.css-token-workspace .css-status{position:absolute;bottom:var(--hui-studio-action-height);left:0;right:0;background:var(--hui-surface);margin:0;padding:var(--hui-studio-xs) var(--hui-studio-pad);font-size:var(--hui-studio-font-xs)}
.css-token-workspace .token-layout-control .hui-icon-button{width:var(--hui-studio-layout-control-width);min-width:var(--hui-studio-layout-control-width);height:var(--hui-studio-control);min-height:var(--hui-studio-control);border:var(--hui-hairline) solid var(--css-studio-line);border-radius:var(--hui-studio-radius)}
.css-token-workspace .css-themes{padding:var(--hui-studio-gap) var(--css-studio-pad);border-top:var(--hui-hairline) solid var(--css-studio-line)}
.css-token-workspace[data-compact=true] .css-scope-select{display:none}
`;
