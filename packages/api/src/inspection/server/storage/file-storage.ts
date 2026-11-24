import { mkdir, open, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { clonePersistedState } from "./clone.js";
import { StorageError } from "./errors.js";
import { FILE_STORAGE_VERSION, INSPECTION_STORAGE_FILE, parseInspectionJson, readRetainedFile } from "./file-format.js";
import { MemoryStorageCore, type CanonicalStorageState } from "./memory-storage.js";
import type {
  ServerStorage,
  ServerStorageOptions,
  StorageScope,
  StorageScopeListOptions,
} from "./types.js";

interface PersistedStorageFile {
  version: typeof FILE_STORAGE_VERSION;
  state: CanonicalStorageState;
}

export class FileStorage implements ServerStorage {
  readonly #directory: string;
  readonly #filePath: string;
  readonly #core: MemoryStorageCore;
  #writeQueue: Promise<void> = Promise.resolve();
  #opened = false;
  #opening: Promise<void> | undefined;
  #ownsLock = false;

  constructor(options: ServerStorageOptions) {
    if (!options.directory?.trim()) throw new TypeError("Persistent storage requires a directory");
    this.#directory = resolve(options.directory);
    this.#filePath = join(this.#directory, INSPECTION_STORAGE_FILE);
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
    if (this.#opening) return this.#opening;
    this.#opening = this.#load();
    try {
      await this.#opening;
    } finally {
      this.#opening = undefined;
    }
  }

  async #load(): Promise<void> {
    try {
      await mkdir(this.#directory, { recursive: true });
      const lock = await open(`${this.#filePath}.lock`, "wx", 0o600);
      this.#ownsLock = true;
      try {
        await lock.writeFile(String(process.pid));
      } finally {
        await lock.close();
      }
      let state: CanonicalStorageState = { issues: [], timeline: [], resolutionMutations: [] };
      try {
        const raw = await readFile(this.#filePath, "utf8");
        state = readRetainedFile(parseInspectionJson(raw), this.#core.limits).state;
      } catch (error) {
        if (!isMissingFile(error)) throw error;
      }
      this.#core.openCanonical(state);
      this.#opened = true;
    } catch (cause) {
      await this.#releaseLock();
      if (cause instanceof StorageError) throw cause;
      throw new StorageError("STORAGE_READ_FAILED", "Unable to open persistent storage with exclusive ownership", { cause });
    }
  }

  async dispose(): Promise<void> {
    await this.#opening?.catch(() => undefined);
    await this.#writeQueue;
    await this.#core.close();
    this.#opened = false;
    await this.#releaseLock();
  }

  async #releaseLock(): Promise<void> {
    if (!this.#ownsLock) return;
    await rm(`${this.#filePath}.lock`, { force: true });
    this.#ownsLock = false;
  }

  hasScope(scope: StorageScope): boolean {
    return this.#core.hasScope(scope);
  }

  listScopes(projectId: string, options?: StorageScopeListOptions) {
    return this.#core.listScopes(projectId, options);
  }

  async #persist(state: CanonicalStorageState): Promise<void> {
    const file: PersistedStorageFile = {
      version: FILE_STORAGE_VERSION,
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
}

function isMissingFile(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && "code" in error && error.code === "ENOENT");
}

export function createPersistentStorage(options: ServerStorageOptions): FileStorage {
  return new FileStorage({ ...options, mode: "persistent" });
}
