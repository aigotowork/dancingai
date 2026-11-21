/** Enlarged value specimens and their same-root anchored disclosure. */
export const cssPreviewStyles=`
.css-workspace{--css-preview-width:300px;--css-preview-height:144px;--css-preview-inset:10px;--css-preview-gap:8px;--css-preview-subject-width:208px;--css-preview-subject-height:94px;--css-preview-font:24px;--css-preview-child:28px;--css-preview-child-min:16px;--css-preview-travel:180px;--css-preview-rule:1px;--css-preview-radius:4px;--css-preview-outline:2px;--css-preview-font-small:11px;--css-preview-heading-weight:600;--css-preview-leading:1.5;--css-preview-space:12px;--css-preview-space-min:0px;--css-preview-space-max:40px;--css-preview-margin:0px}
.css-workspace .css-value-sample:focus-visible{outline:var(--css-preview-outline) solid var(--hui-accent);outline-offset:calc(-1 * var(--css-preview-outline))}
.css-workspace .css-row-value>.css-value-sample{cursor:pointer}
.css-workspace .css-value-preview{display:flex;width:100%;height:var(--css-preview-height);max-width:100%;align-items:center;justify-content:center;overflow:hidden;box-sizing:border-box;padding:var(--css-preview-inset);border:var(--css-preview-rule) solid var(--hui-border);border-radius:var(--css-preview-radius);background:var(--hui-surface);color:var(--hui-accent);font-size:var(--css-preview-font)}
.css-workspace .css-value-preview .css-sample-subject{flex:none;width:var(--css-preview-subject-width);height:var(--css-preview-subject-height);max-width:100%;max-height:100%;box-sizing:border-box;white-space:pre-wrap;overflow:hidden;font-size:var(--css-preview-font);line-height:var(--css-preview-leading)}
.css-workspace :is(.css-sample-border,.css-sample-radius).css-value-preview .css-sample-subject{display:flex;align-items:center;justify-content:center}
.css-workspace .css-sample-spacing.css-value-preview{padding:var(--css-preview-space)}
.css-workspace .css-sample-spacing.css-value-preview .css-sample-subject{height:auto;min-height:var(--css-preview-child);border:var(--css-preview-rule) solid var(--hui-border);background:var(--hui-accent-soft,var(--hui-surface));color:var(--hui-text)}
.css-workspace .css-sample-layout.css-value-preview .css-sample-subject{display:flex;align-items:center;gap:var(--css-preview-gap);grid-template-columns:repeat(2,minmax(0,1fr))}
.css-workspace .css-sample-layout.css-value-preview i{width:var(--css-preview-child);height:var(--css-preview-child);min-width:var(--css-preview-child-min);font:var(--css-preview-font-small)/var(--css-preview-leading) var(--hui-mono);font-style:normal;display:flex;align-items:center;justify-content:center;color:var(--hui-surface);background:var(--hui-accent);border-radius:var(--css-preview-radius)}
.css-workspace .css-sample-motion.css-value-preview{--css-sample-travel:var(--css-preview-travel);justify-content:flex-start;gap:var(--css-preview-gap);cursor:pointer}
.css-workspace .css-sample-motion.css-value-preview .css-sample-subject{width:var(--css-preview-child);height:var(--css-preview-child);border-radius:var(--css-preview-radius);background:currentColor}
.css-workspace .css-value-preview[data-sample-state="expression"] .css-sample-subject{visibility:hidden}
.css-workspace .css-value-preview[data-sample-state="expression"]::after{content:'表达式 · 未解析';font:var(--css-preview-font-small)/var(--css-preview-leading) var(--hui-mono);color:var(--hui-muted)}
.css-workspace .css-sample-popover{box-sizing:border-box;width:min(var(--css-preview-width),calc(100vw - 2 * var(--css-preview-inset)));max-width:calc(100vw - 2 * var(--css-preview-inset));max-height:calc(100dvh - 2 * var(--css-preview-inset));overflow:auto;padding:var(--css-preview-inset);font:var(--css-preview-font-small)/var(--css-preview-leading) var(--hui-mono);color:var(--hui-text)}
.css-workspace .css-sample-popover:popover-open:not([data-hui-placement]){visibility:hidden}
.css-workspace .css-sample-popover header{display:flex;align-items:center;justify-content:space-between;gap:var(--css-preview-gap);margin-bottom:var(--css-preview-gap)}
.css-workspace .css-sample-popover h4{font:inherit;font-weight:var(--css-preview-heading-weight);margin:var(--css-preview-margin);overflow-wrap:anywhere}
.css-workspace .css-sample-popover .css-preview-value{display:block;white-space:pre-wrap;overflow-wrap:anywhere;margin-top:var(--css-preview-gap)}
.css-workspace .css-preview-caption{display:block;color:var(--hui-muted);margin-top:var(--css-preview-gap)}
.css-workspace .css-preview-close[hidden]{display:none}
`;
