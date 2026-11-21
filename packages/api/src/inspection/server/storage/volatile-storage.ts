import { MemoryStorageCore } from "./memory-storage.js";
import type {
  ServerStorage,
  ServerStorageOptions,
  StorageScope,
  StorageScopeListOptions,
} from "./types.js";

export class VolatileStorage implements ServerStorage {
  readonly #core: MemoryStorageCore;

  constructor(options: ServerStorageOptions = {}) {
    this.#core = new MemoryStorageCore("volatile", options);
  }

  get mode() {
    return this.#core.mode;
  }

  get issues() {
    return this.#core.issues;
  }

  get timeline() {
    return this.#core.timeline;
  }

  open(): Promise<void> {
    this.#core.open();
    return Promise.resolve();
  }

  dispose(): Promise<void> {
    return this.#core.close();
  }

  hasScope(scope: StorageScope): boolean {
    return this.#core.hasScope(scope);
  }

  listScopes(projectId: string, options?: StorageScopeListOptions) {
    return this.#core.listScopes(projectId, options);
  }
}
