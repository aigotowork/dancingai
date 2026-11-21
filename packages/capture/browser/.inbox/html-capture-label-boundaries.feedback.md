# Frozen HTML labels must use the final content boundary

Owner: Capture Browser. Status: addressed in [the context-scenarios Task](../../../../.controller/tasks/inspection-context-scenarios.md).

The original real UI copy retained a full technical inventory, then reduced it to semantic page depth 3 and selected subtree depth 3. Labels still repeated descendant content on main, header, aside and their children. Compacting every inventory label first would instead lose text when deeper nodes were removed.

The HTML provider now supplies the existing captureStructure result's visible IDs to the private HTML label projection. Expanded nodes own text outside published descendants; boundary nodes retain their bounded unexpanded content. Explicit accessible names remain even when equal to descendant text. No public DTO or capture-mode option was added.

The selection-free Page call observes semantic depth 3 directly before freezing, so its labels use the same final boundary.

Focused regression: browser/test/html-content.browser.mjs covers page-depth and deep selected-subtree boundaries, mixed text, unchanged explicit names and existing bounded traversal. Actual attempts, original clipboard and build receipts: [worker report](../../../../.controller/tasks/inspection-context-scenarios/html-style.md).
