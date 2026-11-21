/** @aiPurpose Bound interactive current-file reads without selecting a query engine or fallback scope. */
const MiB = 1024 * 1024;
/** Finite input/output policy supplied to each per-root Feedback owner. */
export const localFeedbackReadBudgets = Object.freeze({max_file_bytes: 8 * MiB, max_total_bytes: 8 * MiB,
  max_cell_bytes: 2 * MiB, max_result_bytes: 4 * MiB, max_response_bytes: 8 * MiB, max_sources: 1000, max_diagnostics: 100});
