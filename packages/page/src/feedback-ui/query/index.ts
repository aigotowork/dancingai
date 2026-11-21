/** @aiPurpose Publish local query lifecycle, fixed catalogue checks and canonical read feedback without domain or route ownership. */
export { mapQueryState } from "./state.js";
export type { QueryState } from "./state.js";
export { useWorkbenchQuery } from "./use-query.js";
export { appendCatalogue, isSnapshotExpired } from "./catalogue.js";
export { useFixedCatalogue } from "./use-catalogue.js";
export { queryErrorText } from "./errors.js";
export { ReadFailure } from "./ReadFailure.js";
