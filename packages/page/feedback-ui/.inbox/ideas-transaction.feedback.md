# Resolved: host transaction port for Ideas persistence

Owner: Feedback UI Ideas. Status: resolved at original owner in [repair task](../../../../.controller/inspection-panel-repair/tasks/feedback.md).

Page's original localStorage/exclusive adapter required Web Locks even on ordinary LAN HTTP where that API is absent. Empty-library initialization then failed readiness and the single Feedback owner rejected capture. Do not loosen owner acceptance or simulate CAS with independent localStorage reads/writes.

`IdeaTransactionStorage.transact(decide)` extends original `createIdeaStore` composition. The host supplies an atomic synchronous decision plus optional write and resolves only after commit; Feedback alone validates original IdeaLibrary and revision CAS. Existing read/write/exclusive adapters remain supported for Worker/legacy consumers and isolated memory. Page selects IndexedDB for all updated Ideas clients, preserving old localStorage bytes and refusing later legacy divergence. No parallel Idea DTO or service record is introduced. Actual browser/host evidence stays with the repair integration task.

Optional tags retain the existing `Idea.tags:string[]` contract. Four presets are shortcuts, existing free tags are selectable from this library, removal edits one Idea, filters match exact stored values. There is no global tag rename/delete or server tag catalogue. No existing values are normalized away.
