import type { AdapterPublicContext } from "../../adapters/index.js";

const MAX_REGISTRATIONS = 64;
const MAX_PUBLIC_APIS = 64;
const MAX_LIBRARY_VERSIONS = 64;
const MAX_TEXT_LENGTH = 256;

export interface ClientAdapterContext {
  readonly publicApis?: readonly AdapterPublicContext[];
  readonly libraryVersions?: Readonly<Record<string, string>>;
}

export interface ClientAdapterContextSnapshot {
  readonly generation: number;
  readonly publicApis: readonly AdapterPublicContext[];
  readonly libraryVersions: Readonly<Record<string, string>>;
}

export interface ClientAdapterContextSource {
  getSnapshot(): ClientAdapterContextSnapshot;
  subscribe(listener: (snapshot: ClientAdapterContextSnapshot) => void): () => void;
}

export interface ClientAdapterContextRegistration {
  update(context: ClientAdapterContext): void;
  dispose(): void;
}

export interface ClientAdapterContextAuthority extends ClientAdapterContextSource {
  register(context: ClientAdapterContext): ClientAdapterContextRegistration;
  dispose(): void;
}

export interface ClientAdapterContextLifecycle {
  getSnapshot(): ClientAdapterContextSnapshot;
  subscribe(listener: (snapshot: ClientAdapterContextSnapshot) => void): () => void;
  dispose(): unknown;
}

export interface ClientAdapterContextLifecycleOptions {
  readonly initial?: ClientAdapterContext;
  readonly source?: ClientAdapterContextSource;
}

const EMPTY_CONTEXT = Object.freeze({
  publicApis: Object.freeze([]),
  libraryVersions: Object.freeze({}),
}) satisfies NormalizedClientAdapterContext;
const EMPTY_SNAPSHOT = freezeSnapshot(0, EMPTY_CONTEXT);

/** Creates one bounded registration authority for a development integration entry. */
export function createClientAdapterContextAuthority(): ClientAdapterContextAuthority {
  const registrations = new Map<number, NormalizedClientAdapterContext>();
  const listeners = new Set<(snapshot: ClientAdapterContextSnapshot) => void>();
  let current = EMPTY_SNAPSHOT;
  let nextRegistrationId = 0;
  let disposed = false;

  return { getSnapshot, subscribe, register, dispose };

  function getSnapshot(): ClientAdapterContextSnapshot {
    return current;
  }

  function subscribe(listener: (snapshot: ClientAdapterContextSnapshot) => void): () => void {
    if (disposed) throw new Error("Cannot subscribe to a disposed adapter context authority");
    if (typeof listener !== "function") {
      throw new TypeError("adapter context listener must be callable");
    }
    listeners.add(listener);
    let active = true;
    return () => {
      if (!active) return;
      active = false;
      listeners.delete(listener);
    };
  }

  function register(context: ClientAdapterContext): ClientAdapterContextRegistration {
    if (disposed) throw new Error("Cannot register a disposed adapter context authority");
    if (registrations.size >= MAX_REGISTRATIONS) {
      throw new RangeError("adapter context registration limit exceeded");
    }
    const normalized = normalizeClientAdapterContext(context);
    const registrationId = allocateRegistrationId();
    const candidate = new Map(registrations);
    candidate.set(registrationId, normalized);
    const aggregate = aggregateRegistrations(candidate);
    registrations.set(registrationId, normalized);
    commit(aggregate);

    let active = true;
    return {
      update(next) {
        if (!active) throw new Error("Cannot update a disposed adapter context registration");
        if (disposed) throw new Error("Cannot update a disposed adapter context authority");
        const replacement = normalizeClientAdapterContext(next);
        const previous = registrations.get(registrationId);
        if (previous === undefined) {
          throw new Error("Adapter context registration is unavailable");
        }
        if (sameContext(previous, replacement)) return;
        const candidate = new Map(registrations);
        candidate.set(registrationId, replacement);
        const aggregate = aggregateRegistrations(candidate);
        registrations.set(registrationId, replacement);
        commit(aggregate);
      },
      dispose() {
        if (!active) return;
        active = false;
        if (!registrations.delete(registrationId) || disposed) return;
        commit(aggregateRegistrations(registrations));
      },
    };
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    registrations.clear();
    commit(EMPTY_CONTEXT);
    listeners.clear();
  }

  function commit(context: NormalizedClientAdapterContext): void {
    if (sameSnapshotContext(current, context)) return;
    if (current.generation >= Number.MAX_SAFE_INTEGER) {
      throw new RangeError("adapter context generation exhausted");
    }
    current = freezeSnapshot(current.generation + 1, context);
    for (const listener of [...listeners]) {
      try {
        listener(current);
      } catch {
        // A listener failure cannot roll back a committed context or block siblings.
      }
    }
  }

  function allocateRegistrationId(): number {
    if (nextRegistrationId >= Number.MAX_SAFE_INTEGER) {
      throw new RangeError("adapter context registration identity exhausted");
    }
    nextRegistrationId += 1;
    return nextRegistrationId;
  }
}

/** Owns one copied, monotonic context view and its source subscription. */
export function createClientAdapterContextLifecycle(
  options: ClientAdapterContextLifecycleOptions = {},
): ClientAdapterContextLifecycle {
  if (options.initial !== undefined && options.source !== undefined) {
    throw new TypeError("adapterContext and adapterContextSource are mutually exclusive");
  }

  const listeners = new Set<(snapshot: ClientAdapterContextSnapshot) => void>();
  let current: ClientAdapterContextSnapshot | undefined =
    options.initial === undefined
      ? options.source === undefined
        ? EMPTY_SNAPSHOT
        : undefined
      : freezeSnapshot(0, normalizeClientAdapterContext(options.initial));
  let sourceUnsubscribe: (() => void) | undefined;
  let disposed = false;

  if (options.source !== undefined) {
    assertSource(options.source);
    try {
      sourceUnsubscribe = options.source.subscribe((snapshot) => {
        if (disposed) return;
        try {
          accept(snapshot, false);
        } catch {
          // A malformed later update cannot replace the current validated context.
        }
      });
      if (typeof sourceUnsubscribe !== "function") {
        throw new TypeError("adapterContextSource subscribe must return a function");
      }
      accept(options.source.getSnapshot(), true);
    } catch (error) {
      try {
        sourceUnsubscribe?.();
      } catch {
        // Preserve the source handshake failure.
      }
      sourceUnsubscribe = undefined;
      throw error;
    }
  }

  return { getSnapshot, subscribe, dispose };

  function getSnapshot(): ClientAdapterContextSnapshot {
    return current ?? EMPTY_SNAPSHOT;
  }

  function subscribe(listener: (snapshot: ClientAdapterContextSnapshot) => void): () => void {
    if (disposed) throw new Error("Cannot subscribe to a disposed adapter context lifecycle");
    if (typeof listener !== "function") {
      throw new TypeError("adapter context listener must be callable");
    }
    listeners.add(listener);
    let active = true;
    return () => {
      if (!active) return;
      active = false;
      listeners.delete(listener);
    };
  }

  function dispose(): unknown {
    if (disposed) return undefined;
    disposed = true;
    current = undefined;
    listeners.clear();
    const cleanup = sourceUnsubscribe;
    sourceUnsubscribe = undefined;
    try {
      cleanup?.();
      return undefined;
    } catch (error) {
      return error;
    }
  }

  function accept(value: unknown, initialRead: boolean): void {
    const candidate = normalizeSnapshot(value);
    if (current !== undefined) {
      if (candidate.generation < current.generation) {
        if (initialRead) return;
        throw new TypeError("adapter context generation regressed");
      }
      if (candidate.generation === current.generation) {
        if (!sameSnapshot(current, candidate)) {
          throw new TypeError("adapter context generation conflicted");
        }
        return;
      }
    }
    current = candidate;
    for (const listener of [...listeners]) {
      try {
        listener(candidate);
      } catch {
        // Internal listeners are isolated after the copied context commits.
      }
    }
  }
}

export type NormalizedClientAdapterContext = {
  readonly publicApis: readonly AdapterPublicContext[];
  readonly libraryVersions: Readonly<Record<string, string>>;
};

export function normalizeClientAdapterContext(
  value?: ClientAdapterContext,
): NormalizedClientAdapterContext {
  if (value === undefined) return EMPTY_CONTEXT;
  if (!isRecord(value) || !hasOnlyKeys(value, ["publicApis", "libraryVersions"])) {
    throw new TypeError("adapterContext must be an object with known fields");
  }
  const publicApis = value.publicApis ?? [];
  if (!Array.isArray(publicApis) || publicApis.length > MAX_PUBLIC_APIS) {
    throw new TypeError("adapterContext publicApis are invalid");
  }
  const ids = new Set<string>();
  const normalizedApis = publicApis.map((api) => {
    if (
      !isRecord(api) ||
      !hasOnlyKeys(api, ["id", "kind", "handle", "label", "version"]) ||
      !isBoundedText(api.id) ||
      !isBoundedText(api.kind) ||
      !isHandle(api.handle) ||
      (api.label !== undefined && !isBoundedText(api.label)) ||
      (api.version !== undefined && !isBoundedText(api.version)) ||
      ids.has(api.id)
    ) {
      throw new TypeError("adapterContext public API is invalid");
    }
    ids.add(api.id);
    return Object.freeze({
      id: api.id,
      kind: api.kind,
      handle: api.handle,
      ...(api.label === undefined ? {} : { label: api.label }),
      ...(api.version === undefined ? {} : { version: api.version }),
    });
  });
  const versions = value.libraryVersions ?? {};
  if (!isRecord(versions) || Object.keys(versions).length > MAX_LIBRARY_VERSIONS) {
    throw new TypeError("adapterContext libraryVersions are invalid");
  }
  const normalizedVersions: Record<string, string> = {};
  for (const [name, version] of Object.entries(versions)) {
    if (!isBoundedText(name) || !isBoundedText(version)) {
      throw new TypeError("adapterContext library version is invalid");
    }
    normalizedVersions[name] = version;
  }
  return Object.freeze({
    publicApis: Object.freeze(normalizedApis),
    libraryVersions: Object.freeze(normalizedVersions),
  });
}

function normalizeSnapshot(value: unknown): ClientAdapterContextSnapshot {
  if (
    !isRecord(value) ||
    !hasOnlyKeys(value, ["generation", "publicApis", "libraryVersions"]) ||
    !Object.hasOwn(value, "publicApis") ||
    !Object.hasOwn(value, "libraryVersions") ||
    !isNonNegativeSafeInteger(value.generation)
  ) {
    throw new TypeError("adapter context snapshot is invalid");
  }
  const context = normalizeClientAdapterContext({
    publicApis: value.publicApis as readonly AdapterPublicContext[],
    libraryVersions: value.libraryVersions as Readonly<Record<string, string>>,
  });
  return freezeSnapshot(value.generation, context);
}

function aggregateRegistrations(
  registrations: ReadonlyMap<number, NormalizedClientAdapterContext>,
): NormalizedClientAdapterContext {
  const publicApis: AdapterPublicContext[] = [];
  const apiIds = new Set<string>();
  const libraryVersions: Record<string, string> = {};
  for (const context of registrations.values()) {
    for (const api of context.publicApis) {
      if (apiIds.has(api.id)) {
        throw new TypeError(`adapter context public API id is already registered: ${api.id}`);
      }
      apiIds.add(api.id);
      publicApis.push(api);
      if (publicApis.length > MAX_PUBLIC_APIS) {
        throw new RangeError("adapter context public API limit exceeded");
      }
    }
    for (const [name, version] of Object.entries(context.libraryVersions)) {
      const existing = libraryVersions[name];
      if (existing !== undefined && existing !== version) {
        throw new TypeError(`adapter context library version conflicts: ${name}`);
      }
      libraryVersions[name] = version;
      if (Object.keys(libraryVersions).length > MAX_LIBRARY_VERSIONS) {
        throw new RangeError("adapter context library version limit exceeded");
      }
    }
  }
  return Object.freeze({
    publicApis: Object.freeze([...publicApis]),
    libraryVersions: Object.freeze({ ...libraryVersions }),
  });
}

function freezeSnapshot(
  generation: number,
  context: NormalizedClientAdapterContext,
): ClientAdapterContextSnapshot {
  return Object.freeze({
    generation,
    publicApis: context.publicApis,
    libraryVersions: context.libraryVersions,
  });
}

function sameSnapshot(
  left: ClientAdapterContextSnapshot,
  right: ClientAdapterContextSnapshot,
): boolean {
  return left.generation === right.generation && sameSnapshotContext(left, right);
}

function sameSnapshotContext(
  snapshot: ClientAdapterContextSnapshot,
  context: NormalizedClientAdapterContext,
): boolean {
  return (
    samePublicApis(snapshot.publicApis, context.publicApis) &&
    sameVersions(snapshot.libraryVersions, context.libraryVersions)
  );
}

function sameContext(
  left: NormalizedClientAdapterContext,
  right: NormalizedClientAdapterContext,
): boolean {
  return (
    samePublicApis(left.publicApis, right.publicApis) &&
    sameVersions(left.libraryVersions, right.libraryVersions)
  );
}

function samePublicApis(
  left: readonly AdapterPublicContext[],
  right: readonly AdapterPublicContext[],
): boolean {
  if (left.length !== right.length) return false;
  return left.every((api, index) => {
    const candidate = right[index];
    return (
      candidate !== undefined &&
      api.id === candidate.id &&
      api.kind === candidate.kind &&
      api.handle === candidate.handle &&
      api.label === candidate.label &&
      api.version === candidate.version
    );
  });
}

function sameVersions(
  left: Readonly<Record<string, string>>,
  right: Readonly<Record<string, string>>,
): boolean {
  const leftEntries = Object.entries(left);
  const rightEntries = Object.entries(right);
  return (
    leftEntries.length === rightEntries.length &&
    leftEntries.every(([name, version]) => right[name] === version)
  );
}

function assertSource(value: unknown): asserts value is ClientAdapterContextSource {
  if (!isRecord(value)) throw new TypeError("adapterContextSource must be an object");
  for (const name of ["getSnapshot", "subscribe"]) {
    if (typeof value[name] !== "function") {
      throw new TypeError(`adapterContextSource ${name} must be callable`);
    }
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const allowed = new Set(keys);
  return Object.keys(value).every((key) => allowed.has(key));
}

function isHandle(value: unknown): value is object {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isBoundedText(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= MAX_TEXT_LENGTH &&
    value.trim() === value &&
    !value.includes("\0")
  );
}

function isNonNegativeSafeInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}
