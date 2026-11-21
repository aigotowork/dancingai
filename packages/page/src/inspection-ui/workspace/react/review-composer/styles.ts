import { WORKSPACE_FORM_STYLES } from "../form-styles.js";
export const REVIEW_COMPOSER_STYLES =
  WORKSPACE_FORM_STYLES +
  `
[data-dai-surface] .dai-standalone-review {min-width:0;overflow-wrap:anywhere;}
[data-dai-surface] .dai-standalone-review-target { align-items: center; display: flex; gap: var(--dai-space-3); justify-content: space-between; }
[data-dai-surface] .dai-standalone-review-target p { color: var(--dai-color-muted); font-size: 11px; margin: 3px 0 0; }
[data-dai-surface] .dai-standalone-review-target > div:last-child { display: flex; flex-wrap: wrap; gap: var(--dai-space-2); }
[data-dai-surface] .dai-standalone-review-readiness { display: grid; gap: var(--dai-space-2); margin-bottom: var(--dai-space-3); }
[data-dai-surface] .dai-standalone-review-readiness > div { align-items: center; display: flex; flex-wrap: wrap; gap: var(--dai-space-2); }
[data-dai-surface] .dai-standalone-review-readiness small { color: var(--dai-color-muted); font-size: 10px; }
[data-dai-surface] .dai-standalone-severity { border: 0; display: flex; gap: var(--dai-space-2); margin: 0 0 var(--dai-space-2); padding: 0; }
[data-dai-surface] .dai-standalone-severity legend { font-size: 11px; font-weight: 650; margin-bottom: var(--dai-space-1); }
[data-dai-surface] .dai-standalone-severity label { align-items: center; display: flex; font-size: 12px; gap: var(--dai-space-1); text-transform: capitalize; }
[data-dai-surface] .dai-standalone-checkbox { align-items: center; display: flex; font-size: 12px; gap: var(--dai-space-2); margin: var(--dai-space-2) 0; }
[data-dai-surface] .dai-standalone-completion { border-left: 3px solid var(--dai-color-positive); padding: var(--dai-space-3); }
[data-dai-surface] .dai-standalone-completion h3 { font-size: 16px; margin: var(--dai-space-2) 0; }
[data-dai-surface] .dai-standalone-completion p { font-size: 12px; overflow-wrap: anywhere; }
@media (max-width: 760px) { [data-dai-surface] .dai-standalone-review-target { align-items: stretch; flex-direction: column; } }
`;
