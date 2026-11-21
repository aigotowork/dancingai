/** Local host embedding and React content; panel layout and comment placement remain v2-owned. */
export const localPageStyles = `
:host{--dv-local-tools-layer:2147483001;all:initial;position:fixed;inset:0;z-index:var(--dv-local-tools-layer);pointer-events:none}
:host([hidden]){display:none!important}
.inspection-local-extra{pointer-events:none}.inspection-local-extra:empty{display:none}
.inspection-local-editor{min-height:0}
`;
