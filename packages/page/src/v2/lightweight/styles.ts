/** Collapsing retains the draft and inspection owners. */
export const lightweightStyles=`
.dv-tools[data-mode=lightweight][data-light-expanded=false]>.dv-tool-launcher{position:fixed;right:var(--hui-space-large);bottom:var(--hui-space-large);padding:0;border:0;background:transparent;border-radius:50%}
.dv-tools[data-mode=lightweight][data-light-expanded=false]>.dv-tool-panels,.dv-tools[data-mode=lightweight][data-light-expanded=false]>.dv-tool-status{display:none}
.hui-root .dv-light-ring{width:var(--hui-studio-launcher-size);min-width:var(--hui-studio-launcher-size);height:var(--hui-studio-launcher-size);min-height:var(--hui-studio-launcher-size);border-radius:50%;background:var(--hui-surface);border:var(--hui-hairline) solid var(--hui-border);box-shadow:var(--hui-shadow);color:var(--hui-accent)}
.dv-inline-subject{display:flex;padding:0 0 var(--dv-light-subject-space);margin-bottom:var(--dv-light-subject-space);gap:var(--hui-space-tight);align-items:center;border-bottom:1px solid var(--hui-border)}.dv-inline-target{width:100%;min-width:0;justify-content:flex-start!important;gap:var(--hui-space-tight)!important}.dv-inline-target strong{flex:1;min-width:0;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:var(--hui-font-caption)}.dv-inline-target small{font-size:var(--hui-font-overline);color:var(--hui-muted)}
`;
