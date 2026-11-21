# CSS editing requires property tools

2026-11-02. User feedback: the generic property/value input requires users to know CSS syntax; provide type-specific tools for colors, units, enums, borders and images.

Research and proposed ownership are recorded in the [Task](../../../../products/.controller/context-workspace/css-editing.md) and [design](../../../../products/.docs/inspection-feedback-experience/css/editing.md). Status: research resolved; implementation pending.

Current contract gaps for implementation: `CssWorkspaceRow.details` is formatted evidence, not structured editor metadata; Capture's fixed observation/preview profile excludes background images; `CssWorkspacePreview.reset` resets the entire lease and cannot cancel only the current control's live changes. Start with local drafts and existing atomic `apply`, extend Capture through its public owner when adding background longhands, and do not parse `details` or infer Runtime write authority.
