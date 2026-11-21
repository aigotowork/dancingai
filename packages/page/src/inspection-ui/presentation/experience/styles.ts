/** @aiPurpose Scope original-target/material layout without styling existing Console or host DOM. */
/** @aiPurpose Provide feature-local layout for target and original observation blocks.
 * @aiUsage Install once in the host-owned Document or ShadowRoot alongside the selected shared foundation styles. */
export const INSPECTION_EXPERIENCE_STYLES = `
.ifx-target,.ifx-observation{display:grid;gap:12px;min-width:0;overflow-wrap:anywhere;font:14px/1.6 system-ui;color:var(--hui-text,var(--dai-color-text,#252631));}
.ifx-target header,.ifx-observation header{display:flex;align-items:start;justify-content:space-between;gap:12px;flex-wrap:wrap;}
.ifx-target h3,.ifx-target p,.ifx-observation h3,.ifx-observation p{margin:0;}
.ifx-target h3,.ifx-observation h3{font-size:18px;line-height:1.4;}
.ifx-caption,.ifx-location{color:var(--hui-muted,var(--dai-color-muted,#636675));font-size:12px;}
.ifx-target details{border-top:1px solid var(--hui-border,var(--dai-color-border,#dddfe6));padding-top:8px;}
.ifx-target summary{cursor:pointer;padding:4px 0;}
.ifx-target dl{display:grid;gap:8px;}.ifx-target dt{font-size:12px;}.ifx-target dd{margin:0;}
.ifx-observation figure{margin:0;}.ifx-observation img{display:block;max-width:100%;height:auto;}
.ifx-observation pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:360px;overflow:auto;margin:0;font:13px/1.6 ui-monospace,monospace;}
.ifx-observation aside{padding:12px;border:1px solid var(--hui-border,var(--dai-color-border,#dddfe6));border-radius:6px;}
.ifx-target summary:focus-visible{outline:2px solid var(--hui-focus,var(--dai-color-focus,#6556d9));outline-offset:2px;}
`;
