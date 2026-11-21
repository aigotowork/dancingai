export const cssColorStyles=`
.css-workspace{--css-picker-height:200px;--css-picker-thumb:18px;--css-picker-thumb-border:2px;--css-picker-thumb-outline:0 0 0 1px #64748b;--css-picker-focus:2px;--css-picker-focus-offset:2px;--css-picker-track:16px;--css-picker-track-target:32px;--css-picker-hues:linear-gradient(to right,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00);--css-picker-black:#000;--css-color-channel-height:16px;--css-color-number-width:74px;--css-color-alpha-width:64px;--css-color-checker-size:12px;--css-color-checker-light:#fff;--css-color-checker-dark:#d9dce3;--css-color-picker-radius:6px}
.css-workspace .css-color-control{display:block}
.css-workspace .css-color-heading,.css-workspace .css-color-format{display:flex;align-items:center;gap:var(--css-field-space);margin-block:var(--css-field-space)}
.css-workspace .css-color-format>.hui-input{flex:1;width:0}
.css-workspace .css-color-alpha-number{width:var(--css-color-alpha-width)!important;flex:none!important}
.css-workspace .css-color-heading .css-color-swatch{margin:0}
.css-workspace .css-color-picker{display:block;width:100%;height:var(--css-picker-height);margin-block:var(--css-section-space);border-radius:var(--css-color-picker-radius)}
.css-workspace .css-color-picker[hidden],.css-workspace .css-color-alpha-field[hidden]{display:none}
.css-workspace .css-color-picker .pcr-app,.css-workspace .css-color-picker .pcr-selection{height:100%;width:100%;box-sizing:border-box}
.css-workspace .css-color-picker .pcr-selection{display:grid;grid-template-rows:minmax(0,1fr) var(--css-picker-track-target) var(--css-picker-track-target);gap:var(--css-field-space)}
.css-workspace .css-color-picker :is(.pcr-color-palette,.pcr-color-chooser,.pcr-color-opacity){position:relative;min-width:0;touch-action:none}
.css-workspace .css-color-picker :is(.pcr-color-palette,.pcr-opacity){background:conic-gradient(var(--css-color-checker-light) 25%,var(--css-color-checker-dark) 0 50%,var(--css-color-checker-light) 0 75%,var(--css-color-checker-dark) 0);background-size:var(--css-color-checker-size) var(--css-color-checker-size);border-radius:var(--css-color-picker-radius)}
.css-workspace .css-color-picker .pcr-palette{width:100%;height:100%;border-radius:inherit;cursor:crosshair}
.css-workspace .css-color-picker .pcr-slider{position:absolute;inset-inline:0;top:50%;height:var(--css-picker-track);transform:translateY(-50%);border-radius:var(--css-color-picker-radius);cursor:ew-resize}
.css-workspace .css-color-picker .pcr-hue{background:var(--css-picker-hues)}
.css-workspace .css-color-picker .pcr-opacity{background-image:linear-gradient(to right,transparent,var(--css-picker-opaque-color,var(--css-picker-black))),conic-gradient(var(--css-color-checker-light) 25%,var(--css-color-checker-dark) 0 50%,var(--css-color-checker-light) 0 75%,var(--css-color-checker-dark) 0);background-size:auto,var(--css-color-checker-size) var(--css-color-checker-size)}
.css-workspace .css-color-picker .pcr-picker{position:absolute;z-index:1;box-sizing:border-box;width:var(--css-picker-thumb);height:var(--css-picker-thumb);border:var(--css-picker-thumb-border) solid var(--css-color-checker-light);box-shadow:var(--css-picker-thumb-outline);border-radius:50%;pointer-events:none}
.css-workspace .css-color-picker :is(.pcr-color-chooser,.pcr-color-opacity) .pcr-picker{top:50%;transform:translateY(-50%)}
.css-workspace .css-color-picker [role=slider]:focus-visible{outline:var(--css-picker-focus) solid var(--hui-accent);outline-offset:var(--css-picker-focus-offset)}
.css-workspace .css-color-picker :is(.pcr-color-preview,.pcr-swatches,.pcr-interaction){display:none}
.css-workspace .css-color-channels{display:grid;width:100%;gap:var(--css-field-space)}
.css-workspace .css-color-channel{display:grid;grid-template-columns:var(--css-color-number-width) minmax(0,1fr);align-items:center;gap:var(--css-field-space)}
.css-workspace .css-color-channel input[type=number]{width:100%;min-width:0}
.css-workspace .css-color-channel .css-editor-field{margin:0;display:grid;grid-template-columns:auto minmax(0,1fr);gap:var(--css-control-space)}
.css-workspace .css-color-channel-range,.css-workspace .css-color-alpha{width:100%;min-width:0;height:var(--css-color-channel-height);border-radius:var(--css-corner-radius);accent-color:var(--hui-accent)}
.css-workspace .css-color-channel-range{background:var(--css-color-channel-gradient);appearance:none;cursor:ew-resize}
.css-workspace .css-color-alpha{background-image:var(--css-color-alpha-gradient),conic-gradient(var(--css-color-checker-light) 25%,var(--css-color-checker-dark) 0 50%,var(--css-color-checker-light) 0 75%,var(--css-color-checker-dark) 0);background-size:auto,var(--css-color-checker-size) var(--css-color-checker-size);appearance:none;cursor:ew-resize}
`;
