import {readRetainedAnnotation} from './annotation.js';
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { clonePersistedState } from "./clone.js";
import { StorageError } from "./errors.js";
import { parseLegacyStorage } from "./legacy-format.js";
import { MemoryStorageCore, type StorageState, type CanonicalStorageState } from "./memory-storage.js";
import type {
  ServerStorage,
  ServerStorageOptions,
  StorageScope,
  StorageScopeListOptions,
} from "./types.js";

const STORAGE_FILE_NAME = "dancingai-storage.json";
const STORAGE_VERSION = 2;

interface PersistedStorageFile {
  version: typeof STORAGE_VERSION;
  state: CanonicalStorageState;
}

export class FileStorage implements ServerStorage {
  readonly #directory: string;
  readonly #filePath: string;
  readonly #core: MemoryStorageCore;
  #writeQueue: Promise<void> = Promise.resolve();
  #opened = false;

  constructor(options: ServerStorageOptions) {
    if (!options.directory?.trim()) throw new TypeError("Persistent storage requires a directory");
    this.#directory = resolve(options.directory);
    this.#filePath = join(this.#directory, STORAGE_FILE_NAME);
    this.#core = new MemoryStorageCore("persistent", options, (state) => this.#persist(state));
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

  async open(): Promise<void> {
    if (this.#opened) return;
    try {
      await mkdir(this.#directory, { recursive: true });
    } catch (error) {
      throw new StorageError(
        "STORAGE_READ_FAILED",
        "Unable to create persistent storage directory",
        {
          cause: error,
        },
      );
    }
    let state: StorageState | CanonicalStorageState = { issues: [], timeline: [], resolutionMutations: [] };
    try {
      const raw = await readFile(this.#filePath, "utf8");
      state = this.#parse(raw);
    } catch (error) {
      if (!isMissingFile(error)) {
        if (error instanceof StorageError) throw error;
        throw new StorageError("STORAGE_READ_FAILED", "Unable to read persistent storage", {
          cause: error,
        });
      }
    }
    this.#core.open(state);
    this.#opened = true;
  }

  async dispose(): Promise<void> {
    await this.#writeQueue;
    await this.#core.close();
    this.#opened = false;
  }

  hasScope(scope: StorageScope): boolean {
    return this.#core.hasScope(scope);
  }

  listScopes(projectId: string, options?: StorageScopeListOptions) {
    return this.#core.listScopes(projectId, options);
  }

  async #persist(state: CanonicalStorageState): Promise<void> {
    const file: PersistedStorageFile = {
      version: STORAGE_VERSION,
      state: clonePersistedState(state),
    };
    const body = JSON.stringify(file);
    const temporaryPath = `${this.#filePath}.${process.pid}.${Date.now()}.tmp`;
    const write = this.#writeQueue.then(async () => {
      try {
        await writeFile(temporaryPath, body, { encoding: "utf8", flag: "wx" });
      } catch (error) {
        await rm(temporaryPath, { force: true }).catch(() => undefined);
        throw new StorageError("STORAGE_WRITE_FAILED", "Unable to persist Server storage", {
          cause: error,
        });
      }
      try {
        await rename(temporaryPath, this.#filePath);
      } catch (error) {
        await rm(temporaryPath, { force: true }).catch(() => undefined);
        throw new StorageError("STORAGE_RENAME_FAILED", "Unable to commit Server storage", {
          cause: error,
        });
      }
    });
    this.#writeQueue = write.catch(() => undefined);
    await write;
  }

  #parse(raw: string): StorageState | CanonicalStorageState {
    const checked = parseLegacyStorage(raw, this.#core.limits);
    const original = JSON.parse(raw);
    return original.version === 2 ? {...checked, issues: original.state.issues.map(readRetainedAnnotation)} : checked;
  }
}

function isMissingFile(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && "code" in error && error.code === "ENOENT");
}

export function createPersistentStorage(options: ServerStorageOptions): FileStorage {
  return new FileStorage({ ...options, mode: "persistent" });
}
