# Native inline comments

Follow the [Editor host](../AGENTS.md), [usage](../../../docs/inline.md) and [current Task](../../../../../products/.controller/inline-feedback/task.md). Borrow the existing ReviewSession and shared Feedback inline entry. Own native Comments and versioned TextDocument edits only; never write source through the child or filesystem. Keep source edits unsaved until ordinary VSCode saving, preserve drafts, distinguish unknown effects, and drain admitted edits on close. Tests use disposable Code profiles through the existing runner.
