/** @aiPurpose Compose original feature layout into a scoped opt-in investigation surface. */
import { COMPONENT_WORKSPACE_STYLES } from "../components/styles.js";
import { OPERATION_WORKSPACE_STYLES } from "../operations/styles.js";
import { ISSUE_WORKSPACE_STYLES } from "../styles.js";
/** @aiPurpose Style only the opt-in investigation while retaining original Console styles.
 * @aiUsage Install with @dancingai/ui/styles and page-ui experience styles in the same host-owned root. Existing feature rules are scoped again to this workspace. */
export const INVESTIGATION_WORKSPACE_STYLES =
  [COMPONENT_WORKSPACE_STYLES, OPERATION_WORKSPACE_STYLES, ISSUE_WORKSPACE_STYLES]
    .join("\n")
    .replaceAll("[data-dai-surface]", ".ifx-investigation[data-dai-surface]") +
  `
.ifx-investigation{display:grid;gap:20px;min-width:0;--dai-color-text:var(--hui-text);--dai-color-muted:var(--hui-muted);--dai-color-border:var(--hui-border);--dai-color-surface:var(--hui-surface);--dai-color-surface-muted:var(--hui-canvas);--dai-color-accent:var(--hui-accent);--dai-color-focus:var(--hui-focus);--dai-color-surface-raised:var(--hui-raised);--dai-color-accent-soft:var(--hui-selected);--dai-standalone-accent:var(--hui-accent);--dai-color-positive:var(--hui-success);--dai-color-warning:var(--hui-warning);--dai-color-warning-text:var(--hui-warning);--dai-color-negative:var(--hui-danger);--dai-space-1:4px;--dai-space-2:8px;--dai-space-3:12px;--dai-radius:6px;}
.ifx-investigation-layout{display:grid;grid-template-columns:minmax(180px,.35fr) minmax(0,1fr);gap:20px;}
.ifx-investigation-layout>*{min-width:0;}.ifx-investigation [hidden]{display:none;}
.ifx-investigation[data-narrow="true"] .ifx-investigation-layout{display:block;}
.ifx-investigation .dai-button{font:inherit;min-height:36px;padding:6px 12px;border:1px solid var(--hui-border);border-radius:6px;background:var(--hui-surface);color:inherit;cursor:pointer;}
.ifx-investigation .dai-button:disabled{cursor:default;opacity:.6;}.ifx-investigation .dai-button:focus-visible{outline:2px solid var(--hui-focus);outline-offset:2px;}
.ifx-investigation .dai-standalone-tree__identity strong{font-size:14px;}.ifx-investigation .dai-standalone-tree__identity small,.ifx-investigation .dai-standalone-values dt span,.ifx-investigation .dai-standalone-values small{font-size:12px;}
.ifx-investigation .dai-standalone-navigator__toolbar{display:flex;justify-content:space-between;align-items:center;gap:8px;}
.ifx-operation-activity li{padding:12px 0;border-top:1px solid var(--hui-border);overflow-wrap:anywhere;}.ifx-operation-activity p{margin:4px 0;}
.ifx-investigation .dai-standalone-muted,.ifx-investigation .dai-standalone-evidence,.ifx-investigation .dai-standalone-traces small,.ifx-investigation .dai-standalone-terminal small,.ifx-investigation .dai-standalone-operation-list small,.ifx-investigation .dai-standalone-field small{font-size:12px;}
@media(max-width:760px){.ifx-investigation-layout{grid-template-columns:minmax(0,1fr);}}
`;
