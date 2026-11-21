import type { ScreenshotProvider } from "../../runtime/visual/index.js";
import {
  type ClientScreenshotHostRegistration,
  normalizeClientScreenshotHostRegistration,
} from "./screenshot-host-contract.js";

export interface ClientScreenshotProviderSnapshot {
  readonly generation: number;
  readonly provider?: ScreenshotProvider;
  readonly host?: ClientScreenshotHostRegistration;
}

export type ClientScreenshotProvider = ScreenshotProvider;

export interface ClientScreenshotProviderSource {
  getSnapshot(): ClientScreenshotProviderSnapshot;
  subscribe(listener: (snapshot: ClientScreenshotProviderSnapshot) => void): () => void;
}

export interface ClientScreenshotProviderRegistration {
  update(provider: ClientScreenshotProvider, host?: ClientScreenshotHostRegistration): void;
  dispose(): void;
}

export interface ClientScreenshotProviderAuthority extends ClientScreenshotProviderSource {
  register(
    provider: ClientScreenshotProvider,
    host?: ClientScreenshotHostRegistration,
  ): ClientScreenshotProviderRegistration;
  dispose(): void;
}

/** Stable HMR/prune authority. Exactly one atomic provider/host registration may be live. */
export function createClientScreenshotProviderAuthority(): ClientScreenshotProviderAuthority {
  const listeners = new Set<(snapshot: ClientScreenshotProviderSnapshot) => void>();
  let generation = 0;
  let provider: ScreenshotProvider | undefined;
  let host: ClientScreenshotHostRegistration | undefined;
  let registered = false;
  let disposed = false;

  return { getSnapshot, subscribe, register, dispose };

  function getSnapshot(): ClientScreenshotProviderSnapshot {
    return Object.freeze({
      generation,
      ...(provider === undefined ? {} : { provider }),
      ...(host === undefined ? {} : { host }),
    });
  }

  function subscribe(listener: (snapshot: ClientScreenshotProviderSnapshot) => void): () => void {
    if (disposed) return () => undefined;
    listeners.add(listener);
    let active = true;
    return () => {
      if (!active) return;
      active = false;
      listeners.delete(listener);
    };
  }

  function register(
    nextProvider: ScreenshotProvider,
    nextHost?: ClientScreenshotHostRegistration,
  ): ClientScreenshotProviderRegistration {
    assertProvider(nextProvider);
    const normalizedHost = normalizeOptionalHost(nextHost);
    if (disposed) throw new Error("Cannot register a disposed Screenshot provider authority");
    if (registered) throw new Error("A Screenshot provider registration is already active");
    registered = true;
    provider = nextProvider;
    host = normalizedHost;
    advance();
    let active = true;
    return {
      update(updatedProvider, updatedHost) {
        if (!active) throw new Error("Cannot update a disposed Screenshot provider registration");
        if (disposed) throw new Error("Cannot update a disposed Screenshot provider authority");
        assertProvider(updatedProvider);
        const normalizedUpdatedHost = normalizeOptionalHost(updatedHost);
        provider = updatedProvider;
        host = normalizedUpdatedHost;
        advance();
      },
      dispose() {
        if (!active) return;
        active = false;
        if (!registered) return;
        registered = false;
        provider = undefined;
        host = undefined;
        if (!disposed) advance();
      },
    };
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    registered = false;
    provider = undefined;
    host = undefined;
    advance();
    listeners.clear();
  }

  function advance(): void {
    generation = nextGeneration(generation);
    const snapshot = getSnapshot();
    for (const listener of [...listeners]) listener(snapshot);
  }
}

export function assertClientScreenshotProviderSource(value: ClientScreenshotProviderSource): void {
  if (
    typeof value !== "object" ||
    value === null ||
    typeof value.getSnapshot !== "function" ||
    typeof value.subscribe !== "function"
  ) {
    throw new TypeError("Invalid Screenshot provider source");
  }
}

export function normalizeClientScreenshotProviderSnapshot(
  value: ClientScreenshotProviderSnapshot,
): ClientScreenshotProviderSnapshot {
  if (
    typeof value !== "object" ||
    value === null ||
    !Number.isSafeInteger(value.generation) ||
    value.generation < 0
  ) {
    throw new TypeError("Invalid Screenshot provider snapshot");
  }
  if (value.provider !== undefined) assertProvider(value.provider);
  if (value.host !== undefined && value.provider === undefined) {
    throw new TypeError("Screenshot host registration requires a provider");
  }
  const host = normalizeOptionalHost(value.host);
  return Object.freeze({
    generation: value.generation,
    ...(value.provider === undefined ? {} : { provider: value.provider }),
    ...(host === undefined ? {} : { host }),
  });
}

export function emptyClientScreenshotProviderSnapshot(): ClientScreenshotProviderSnapshot {
  return Object.freeze({ generation: 0 });
}

function normalizeOptionalHost(
  value: ClientScreenshotHostRegistration | undefined,
): ClientScreenshotHostRegistration | undefined {
  return value === undefined ? undefined : normalizeClientScreenshotHostRegistration(value);
}

function assertProvider(value: unknown): asserts value is ScreenshotProvider {
  if (typeof value !== "function") throw new TypeError("Screenshot provider must be callable");
}

function nextGeneration(value: number): number {
  return value >= Number.MAX_SAFE_INTEGER ? 1 : value + 1;
}
