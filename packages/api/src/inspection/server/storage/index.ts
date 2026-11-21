import { FileStorage } from "./file-storage.js";
import type { ServerStorage, ServerStorageOptions } from "./types.js";
import { VolatileStorage } from "./volatile-storage.js";

export * from "./coordinator.js";
export * from "./errors.js";
export * from "./file-storage.js";
export * from "./types.js";
export * from "./volatile-storage.js";

export function createServerStorage(options: ServerStorageOptions = {}): ServerStorage {
  return options.mode === "persistent" ? new FileStorage(options) : new VolatileStorage(options);
}

export type {RetainedAnnotation, RetainedInspectionContext} from './annotation.js';
