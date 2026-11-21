# Inspection presentation

The supported Page, React and browser entries render the current Inspection Studio only. `mountInspectionPage` has no UI-version selector or legacy fallback.

Current design and implementation mapping: [Inspection Studio](../../../../../.docs/designs/inspection-studio.md). The shared foundation and snapshot adapter remain in `packages/page/src/inspection-ui/presentation` for current consumers.

The close action in either Studio heading collapses the entire workspace and retains its drafts and mounted panel roots. During HTML, Runtime, CSS, canvas-object or text selection, the workspace and toolbar are temporarily hidden; finishing or cancelling restores the prior panels without clearing drafts.

Use the [current Inspection Studio](../../../../../.docs/designs/inspection-studio.md) through the public Page mount. The former renderer and its mount have been removed.
