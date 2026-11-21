# Selection and preview must preserve separate identity and visual authority

Status: resolved in the existing Explorer owner; 2026-11-11 user follow-up.

Recurring issue: coarse overview projection was reused as point identity and transient emphasis reused confirmed-selection fill. Root-selected/all-depth fixtures plus callback-only assertions did not catch a child selected at depth1 becoming a whole-page visual selection. Duplicate component display names additionally exposed a bad acceptance locator assumption.

Owner decision and durable scenario matrix: [Outline task](../../../../.controller/inspection-panel-repair/tasks/outline.md#active-follow-up-confirmed-child-versus-automatic-ancestor-preview). Stable behavior: [architecture](../docs/architecture.md#selected-and-hierarchy-presentation). Acceptance/red-to-green evidence: [receipt](../../../../.controller/inspection-panel-repair/evidence/selection-hover/README.md).

The shared surface now preserves exact identity independently of density, suppresses automatic selected ancestors, distinguishes preview visually and invalidates pending work on newer intent. Both adapters execute the same maintained scenario runner through the normal development test command. Tests assert original selected details/roots and actual preview role/fill/ID, not only callback counts. Same-named siblings are identified by ID. Future changes to point/selection/focus/depth/labels must run `test:exploration` with the existing package tooling; this is regression coverage, not a new manual approval gate.
