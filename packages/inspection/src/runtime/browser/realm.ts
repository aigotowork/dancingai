import type { ComponentIndexRecord } from "@dancingai/inspection-contracts/values";

export type BrowserListener = (event: Event) => void;

export interface BrowserEventTarget extends EventTarget {
  addEventListener(
    type: string,
    listener: BrowserListener,
    options?: boolean | AddEventListenerOptions,
  ): void;
  removeEventListener(
    type: string,
    listener: BrowserListener,
    options?: boolean | EventListenerOptions,
  ): void;
}

export type FetchFunction = (...args: unknown[]) => unknown;

export interface BrowserConsole {
  error: (...args: unknown[]) => unknown;
}

export interface BrowserHistory {
  pushState: (...args: unknown[]) => unknown;
  replaceState: (...args: unknown[]) => unknown;
}

export interface XMLHttpRequestLike extends BrowserEventTarget {
  readonly status: number;
  readonly statusText: string;
  readonly responseURL?: string;
  readonly responseType?: string;
  readonly response?: unknown;
  readonly responseText?: string;
  getResponseHeader?(name: string): string | null;
  open(method: string, url: string, ...args: unknown[]): unknown;
  send(body?: unknown): unknown;
  abort(): unknown;
}

export interface XMLHttpRequestConstructor {
  readonly prototype: XMLHttpRequestLike;
  new (...args: never[]): XMLHttpRequestLike;
}

/** The browser surface is injected so collectors can be tested in a fake realm. */
export interface BrowserGlobal extends BrowserEventTarget {
  console?: BrowserConsole;
  fetch?: FetchFunction;
  XMLHttpRequest?: XMLHttpRequestConstructor;
  history?: BrowserHistory;
  location?: { readonly href: string };
}

export interface BrowserRealm {
  readonly global: BrowserGlobal;
}

export interface ComponentAttribution {
  readonly status: "ok" | "not-found" | "unavailable" | "stale" | "ambiguous" | "error";
  readonly component?: ComponentIndexRecord;
  readonly reason?: string;
}

export type ComponentAttributionResolver = (element: Element) => ComponentAttribution;

export function createBrowserRealm(global?: BrowserGlobal | Window): BrowserRealm {
  return { global: (global ?? globalThis) as unknown as BrowserGlobal };
}

export function getDefaultBrowserRealm(): BrowserRealm | undefined {
  const candidate = globalThis as unknown as { window?: BrowserGlobal };
  return candidate.window === undefined ? undefined : createBrowserRealm(candidate.window);
}
