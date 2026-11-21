import type { StorageOptions } from "./storage/options.js";
import type { ProjectScope } from "./scope.js";
/** Original physical store and complete project/Actor scope; never inferred from a UI selection. */
export type ProjectStoreTarget = ProjectScope & Pick<StorageOptions, "backend" | "dataDir">;
