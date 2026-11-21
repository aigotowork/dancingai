/** @aiPurpose Own floating panel sizing and task scroll boundaries inside the ShadowRoot. */
export const panelLayoutStyles = `
.dv-shell.dv-expanded{display:flex;flex-direction:column;height:min(max(var(--dv-min-height),var(--dv-height)),calc(100dvh - var(--dv-top) - 12px))}
.dv-shell.dv-collapsed{width:max-content;max-width:calc(100vw - 24px)}
.dv-workspace{position:relative;display:flex;flex-direction:column;flex:1;min-height:0;background:white;border:1px solid #dce6f4;border-top:0;border-radius:0 0 15px 15px;overflow:auto}
.dv-body{overflow:auto;overscroll-behavior:contain;min-height:140px;flex:1;scrollbar-width:thin;scrollbar-color:#d7e2f1 transparent}
@media(max-width:479px){.dv-shell.dv-collapsed{top:auto!important;bottom:12px!important;left:auto!important;right:12px!important}}
`;
